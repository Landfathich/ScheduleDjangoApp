from django.core.management.base import BaseCommand

from core.services.payment_service import calculate_weekly_payments


class Command(BaseCommand):
    help = 'Автоматическая генерация недельных выплат преподавателям'

    def handle(self, *args, **options):
        result = calculate_weekly_payments()

        generated = sum(
            item['status'] == 'generated'
            for item in result['results']
        )
        blocked = sum(
            item['status'] == 'blocked'
            for item in result['results']
        )

        self.stdout.write(
            self.style.SUCCESS(
                f"Выплаты за {result['week_start']} - "
                f"{result['week_end']}: "
                f"создано {generated}, заблокировано {blocked}"
            )
        )
