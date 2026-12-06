from datetime import date, time, timedelta
from decimal import Decimal
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.db.models.signals import post_save
from django.test import TestCase

from clients.models import Client
from core.models import Lesson, Student, Teacher, TeacherPayment
from core.services.payment_service import calculate_weekly_payments
from finance.signals import teacher_payment_created

User = get_user_model()


class WeeklyPaymentServiceTests(TestCase):
    def setUp(self):
        self.week_start = date(2026, 11, 30)
        self.week_end = self.week_start + timedelta(days=6)

        self.user = User.objects.create_user(
            username='test_teacher',
            password='test-password',
            first_name='Тестовый',
            last_name='Преподаватель',
        )
        self.teacher = Teacher.objects.create(user=self.user)

        self.client_obj = Client.objects.create(
            name='Тестовый родитель',
            balance=10,
            lifecycle_status='active',
        )

        self.student = Student.objects.create(
            name='Тестовый ученик',
            teacher=self.teacher,
            client=self.client_obj,
        )

    def create_lesson(self, day, status):
        return Lesson.objects.create(
            student=self.student,
            teacher=self.teacher,
            student_name=self.student.name,
            course='Python',
            lesson_type='single',
            status=status,
            date=self.week_start + timedelta(days=day),
            time=time(12, 0),
        )

    @patch('core.services.payment_service.create_notification')
    def test_scheduled_lesson_blocks_payment(self, mock_notification):
        self.create_lesson(0, 'completed')
        self.create_lesson(1, 'completed')
        self.create_lesson(2, 'canceled')
        scheduled = self.create_lesson(3, 'scheduled')

        result = calculate_weekly_payments(
            week_start=self.week_start,
            teacher_id=self.teacher.id,
        )

        payment = TeacherPayment.objects.get(
            teacher=self.teacher,
            week_start_date=self.week_start,
        )

        self.assertTrue(payment.is_blocked)
        self.assertFalse(payment.is_paid)
        self.assertEqual(payment.lessons_count, 2)
        self.assertEqual(payment.amount, Decimal('1000.00'))
        self.assertEqual(len(payment.blocked_lessons), 1)
        self.assertEqual(payment.blocked_lessons[0]['id'], scheduled.id)
        self.assertEqual(result['results'][0]['status'], 'blocked')

    @patch('core.services.payment_service.create_notification')
    def test_retry_generates_payment_after_lesson_completed(self, mock_notification):
        self.create_lesson(0, 'completed')
        self.create_lesson(1, 'completed')
        scheduled = self.create_lesson(2, 'scheduled')

        calculate_weekly_payments(
            week_start=self.week_start,
            teacher_id=self.teacher.id,
        )

        scheduled.status = 'completed'
        scheduled.save(update_fields=['status'])

        result = calculate_weekly_payments(
            week_start=self.week_start,
            teacher_id=self.teacher.id,
        )

        payment = TeacherPayment.objects.get(
            teacher=self.teacher,
            week_start_date=self.week_start,
        )

        self.assertFalse(payment.is_blocked)
        self.assertEqual(payment.lessons_count, 3)
        self.assertEqual(payment.amount, Decimal('1500.00'))
        self.assertEqual(result['results'][0]['status'], 'generated')

    @patch('core.services.payment_service.create_notification')
    def test_completed_and_canceled_lessons_generate_payment(self, mock_notification):
        self.create_lesson(0, 'completed')
        self.create_lesson(1, 'completed')
        self.create_lesson(2, 'canceled')

        result = calculate_weekly_payments(
            week_start=self.week_start,
            teacher_id=self.teacher.id,
        )

        payment = TeacherPayment.objects.get(
            teacher=self.teacher,
            week_start_date=self.week_start,
        )

        self.assertFalse(payment.is_blocked)
        self.assertEqual(payment.lessons_count, 2)
        self.assertEqual(payment.amount, Decimal('1000.00'))
        self.assertEqual(result['results'][0]['status'], 'generated')

    @patch('core.services.payment_service.create_notification')
    def test_paid_payment_is_not_overwritten(self, mock_notification):
        self.create_lesson(0, 'completed')

        calculate_weekly_payments(
            week_start=self.week_start,
            teacher_id=self.teacher.id,
        )

        payment = TeacherPayment.objects.get(
            teacher=self.teacher,
            week_start_date=self.week_start,
        )
        post_save.disconnect(
            teacher_payment_created,
            sender=TeacherPayment,
        )

        try:
            payment.is_paid = True
            payment.payment_date = self.week_end
            payment.save()
        finally:
            post_save.connect(
                teacher_payment_created,
                sender=TeacherPayment,
            )

        self.create_lesson(1, 'completed')

        calculate_weekly_payments(
            week_start=self.week_start,
            teacher_id=self.teacher.id,
        )

        payment.refresh_from_db()

        self.assertTrue(payment.is_paid)
        self.assertEqual(payment.lessons_count, 1)
        self.assertEqual(payment.amount, Decimal('500.00'))

    @patch('core.services.payment_service.create_notification')
    def test_payment_is_zeroed_when_all_lessons_are_cancelled(self, mock_notification):
        lesson = self.create_lesson(0, 'completed')

        calculate_weekly_payments(
            week_start=self.week_start,
            teacher_id=self.teacher.id,
        )

        payment = TeacherPayment.objects.get(
            teacher=self.teacher,
            week_start_date=self.week_start,
        )

        self.assertEqual(payment.amount, Decimal('500.00'))
        self.assertEqual(payment.lessons_count, 1)

        lesson.status = 'canceled'
        lesson.save(update_fields=['status'])

        calculate_weekly_payments(
            week_start=self.week_start,
            teacher_id=self.teacher.id,
        )

        payment.refresh_from_db()

        self.assertEqual(payment.amount, Decimal('0.00'))
        self.assertEqual(payment.lessons_count, 0)
        self.assertFalse(payment.is_blocked)
        self.assertEqual(payment.blocked_lessons, [])
        self.assertFalse(payment.is_paid)

    @patch('core.services.payment_service.create_notification')
    def test_blocked_teacher_does_not_affect_other_teachers(self, mock_notification):
        self.create_lesson(0, 'completed')
        self.create_lesson(1, 'scheduled')

        second_user = User.objects.create_user(
            username='test_teacher_2',
            password='test-password',
            first_name='Второй',
            last_name='Преподаватель',
        )
        second_teacher = Teacher.objects.create(user=second_user)

        second_student = Student.objects.create(
            name='Второй ученик',
            teacher=second_teacher,
            client=self.client_obj,
        )

        Lesson.objects.create(
            student=second_student,
            teacher=second_teacher,
            student_name=second_student.name,
            course='Python',
            lesson_type='single',
            status='completed',
            date=self.week_start,
            time=time(13, 0),
        )

        result = calculate_weekly_payments(
            week_start=self.week_start,
        )

        first_payment = TeacherPayment.objects.get(
            teacher=self.teacher,
            week_start_date=self.week_start,
        )
        second_payment = TeacherPayment.objects.get(
            teacher=second_teacher,
            week_start_date=self.week_start,
        )

        self.assertTrue(first_payment.is_blocked)
        self.assertFalse(second_payment.is_blocked)
        self.assertEqual(second_payment.lessons_count, 1)
        self.assertEqual(second_payment.amount, Decimal('500.00'))

        statuses = {
            item['teacher_id']: item['status']
            for item in result['results']
            if 'teacher_id' in item
        }

        self.assertEqual(statuses[self.teacher.id], 'blocked')
        self.assertEqual(statuses[second_teacher.id], 'generated')
