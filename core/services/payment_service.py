from datetime import timedelta
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.db import transaction
from django.utils import timezone

from core.constants import get_excluded_teacher_ids
from core.models import Lesson, Teacher, TeacherPayment
from notifications.services import create_notification


def calculate_weekly_payments(week_start=None, teacher_id=None):
    """
    Генерирует выплаты за предыдущую календарную неделю.
    Можно передать week_start и teacher_id для повторной генерации
    выплаты конкретному преподавателю за исходную неделю.
    """
    today = timezone.localdate()

    if week_start is None:
        last_sunday = today - timedelta(days=today.weekday() + 1)
        week_start = last_sunday - timedelta(days=6)

    week_end = week_start + timedelta(days=6)
    due_date = week_end + timedelta(days=7)

    teachers = Teacher.objects.exclude(
        user__id__in=get_excluded_teacher_ids()
    )

    if teacher_id is not None:
        teachers = teachers.filter(id=teacher_id)

    results = []

    for teacher in teachers.select_related('user'):
        with transaction.atomic():
            teacher = Teacher.objects.select_for_update().select_related('user').get(
                pk=teacher.pk
            )

            lessons = Lesson.objects.filter(
                teacher=teacher,
                date__gte=week_start,
                date__lte=week_end,
            )

            blocked_lessons = [
                {
                    'id': lesson.id,
                    'date': lesson.date.isoformat() if lesson.date else None,
                    'time': lesson.time.isoformat() if lesson.time else None,
                    'student_name': lesson.student_name,
                }
                for lesson in lessons.filter(status='scheduled')
            ]

            completed_lessons = lessons.filter(status='completed')
            count = completed_lessons.count()

            payment = TeacherPayment.objects.filter(
                teacher=teacher,
                week_start_date=week_start,
            ).first()

            if payment and payment.is_paid:
                results.append({
                    'teacher': teacher.user.get_full_name(),
                    'status': 'already_paid',
                    'amount': float(payment.amount),
                })
                continue

            if blocked_lessons:
                created = payment is None

                if created:
                    payment = TeacherPayment.objects.create(
                        teacher=teacher,
                        week_start_date=week_start,
                        week_end_date=week_end,
                        lessons_count=count,
                        amount=Decimal(count) * Decimal('500.00'),
                        due_date=due_date,
                        is_blocked=True,
                        blocked_lessons=blocked_lessons,
                    )
                else:
                    payment.week_end_date = week_end
                    payment.lessons_count = count
                    payment.amount = Decimal(count) * Decimal('500.00')
                    payment.due_date = due_date
                    payment.is_blocked = True
                    payment.blocked_lessons = blocked_lessons
                    payment.save()

                results.append({
                    'teacher': teacher.user.get_full_name(),
                    'teacher_id': teacher.id,
                    'status': 'blocked',
                    'lessons': blocked_lessons,
                })

                if created:
                    body = (
                        f'Выплата за {week_start:%d.%m.%Y} – '
                        f'{week_end:%d.%m.%Y} пока не сформирована.\n'
                        f'Не отмечено уроков: {len(blocked_lessons)}.'
                    )

                    create_notification(
                        teacher.user,
                        'Необходимо отметить уроки',
                        body,
                    )

                    User = get_user_model()
                    admin = User.objects.filter(username='land').first()

                    if admin:
                        create_notification(
                            admin,
                            f'Не сформирована выплата: {teacher.user.get_full_name()}',
                            body,
                        )

                continue

            if count == 0:
                if payment is not None:
                    payment.week_end_date = week_end
                    payment.lessons_count = 0
                    payment.amount = Decimal('0.00')
                    payment.due_date = due_date
                    payment.is_blocked = False
                    payment.blocked_lessons = []
                    payment.save()

                results.append({
                    'teacher': teacher.user.get_full_name(),
                    'teacher_id': teacher.id,
                    'status': 'no_lessons',
                })
                continue

            amount = Decimal(count) * Decimal('500.00')

            if payment is None:
                payment = TeacherPayment.objects.create(
                    teacher=teacher,
                    week_start_date=week_start,
                    week_end_date=week_end,
                    lessons_count=count,
                    amount=amount,
                    due_date=due_date,
                    is_blocked=False,
                    blocked_lessons=[],
                )
            else:
                payment.week_end_date = week_end
                payment.lessons_count = count
                payment.amount = amount
                payment.due_date = due_date
                payment.is_blocked = False
                payment.blocked_lessons = []
                payment.save()

            results.append({
                'teacher': teacher.user.get_full_name(),
                'teacher_id': teacher.id,
                'status': 'generated',
                'lessons': count,
                'amount': float(amount),
                'payment_id': payment.id,
            })

    return {
        'week_start': week_start,
        'week_end': week_end,
        'results': results,
    }
