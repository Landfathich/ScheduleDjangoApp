import {Modal} from './modal.js';
import {formatDate} from "../utils.js";
import {repository} from "../app.js";
import {TeachersModal} from "./teachersModal.js";

export class PaymentsModal extends Modal {
    constructor(options = {}) {
        super({
            title: 'Выплаты преподавателям',
            modalClass: 'payments-modal',
            ...options
        });

        this.loadPaymentsData();
        this.setupPaymentsEvents();
    }

    setupPaymentsEvents() {
        this.modalElement.addEventListener('click', async (e) => {
            if (e.target.id === 'generate-payments-btn') {
                await this.generatePayments();
            }
        });
    }

    async generatePayments() {
        const btn = this.modalElement.querySelector('#generate-payments-btn');

        try {
            btn.disabled = true;
            btn.textContent = 'Генерация...';

            const response = await fetch('/generate-payments/', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-CSRFToken': repository.csrfToken,
                },
                credentials: 'include',
            });

            const data = await response.json();

            if (!response.ok || data.status !== 'success') {
                throw new Error(data.message || 'Ошибка генерации выплат');
            }

            const generated = data.results.filter(
                item => item.status === 'generated'
            ).length;

            const blocked = data.results.filter(
                item => item.status === 'blocked'
            ).length;

            const alreadyPaid = data.results.filter(
                item => item.status === 'already_paid'
            ).length;

            const noLessons = data.results.filter(
                item => item.status === 'no_lessons'
            ).length;

            showNotification(
                `Генерация завершена. Создано: ${generated}, заблокировано: ${blocked}, уже оплачено: ${alreadyPaid}, без уроков: ${noLessons}`,
                blocked > 0 ? 'warning' : 'success'
            );

            await this.loadPaymentsData();

        } catch (error) {
            showNotification(error.message, 'error');
            console.error('Ошибка генерации выплат:', error);
        } finally {
            const currentBtn = this.modalElement.querySelector('#generate-payments-btn');

            if (currentBtn) {
                currentBtn.disabled = false;
                currentBtn.textContent = 'Пересчитать выплаты за прошлую неделю';
            }
        }
    }

    async loadPaymentsData() {
        try {
            const response = await fetch('/payments/');
            const data = await response.json();

            if (data.status === 'success') {
                this.displayPayments(data.payments);
            } else {
                throw new Error(data.message || 'Ошибка загрузки данных');
            }
        } catch (error) {
            this.updateContent(`
            <div class="payments-error">
                <p>Ошибка: ${error.message}</p>
                <button class="submit-button" id="retry-payments-btn">
                    Попробовать снова
                </button>
            </div>
        `);
        }
    }


    displayPayments(payments) {
        const isEmpty = !payments || payments.length === 0;

        if (isEmpty) {
            this.updateContent(`
            <div class="payments-empty">
                <p class="no-payments">Нет данных о выплатах</p>
            </div>
        `);
        } else {
            const paymentsHTML = payments.map(payment => {
                const blocked = payment.is_blocked;

                const blockedLessonsHTML = blocked
                    ? `
                <div class="payment-blocked-info">
                    <strong>Выплата заблокирована.</strong>
                    <p>Преподаватель не отметил следующие уроки:</p>
                    <ul>
                        ${(payment.blocked_lessons || []).map(lesson => `
                            <li>
                                ${formatDate(new Date(lesson.date))}
                                ${lesson.time || ''}
                                ${lesson.student_name || ''}
                            </li>
                        `).join('')}
                    </ul>
                    <p>Предварительная сумма рассчитана по уже проведённым урокам. Выплата станет доступна после отметки всех уроков.</p>
                    <button
                        class="retry-payment-btn"
                        data-teacher-id="${payment.teacher_id}"
                        data-week-start="${payment.week_start}"
                    >
                        Повторить генерацию
                    </button>
                </div>
            `
                    : '';

                return `
                <div class="form-group payment-item" data-payment-id="${payment.id}">
                    <div class="payment-row">
                        <span class="payment-label">Сгенерировано:</span>
                        <span class="payment-value">
                            ${new Date(payment.created_at).toLocaleString('ru-RU')}
                        </span>
                    </div>

                    <div class="payment-row">
                        <span class="payment-label">Оплатить до:</span>
                        <span class="payment-value">
                            ${new Date(payment.due_date).toLocaleDateString('ru-RU')}
                        </span>
                    </div>

                    <div class="payment-row">
                        <span class="payment-label">Преподаватель:</span>
                        <span class="payment-value">
                            <button class="teacher-link"
                                data-teacher-id="${payment.teacher_id}"
                                data-user-id="${payment.user_id}">
                                ${payment.teacher}
                            </button>
                        </span>
                    </div>

                    <div class="payment-row">
                        <span class="payment-label">Период:</span>
                        <span class="payment-value">
                            ${formatDate(new Date(payment.week_start))} -
                            ${formatDate(new Date(payment.week_end))}
                        </span>
                    </div>

                    <div class="payment-row">
                        <span class="payment-label">${blocked ? 'Проведено уроков:' : 'Уроков:'}</span>
                        <span class="payment-value">${payment.lessons}</span>
                    </div>

                    <div class="payment-row">
                        <span class="payment-label">${blocked ? 'Предварительная сумма:' : 'Сумма:'}</span>
                        <span class="payment-value">${payment.amount} руб.</span>
                    </div>

                    <div class="payment-row">
                        <span class="payment-label">Статус:</span>
                        <span class="payment-status ${
                    blocked ? 'blocked' : payment.is_paid ? 'paid' : 'unpaid'
                }">
                            ${
                    blocked ? 'Заблокирована' :
                        payment.is_paid ? 'Оплачено' : 'Не оплачено'
                }
                        </span>
                    </div>

                    ${blockedLessonsHTML}

                    ${!blocked && Number(payment.amount) > 0 ? `
                        <div class="payment-row">
                            <button class="pay-btn"
                                data-payment-id="${payment.id}">
                                Оплатить
                            </button>
                        </div>
                    ` : ''}
                </div>
            `;
            }).join('');

            this.updateContent(`
            <div class="payments-list">
                ${paymentsHTML}
            </div>
        `);
        }

        const footer = this.modalElement.querySelector('.modal-footer');

        footer.innerHTML = `
        <div class="payments-generation-info">
            <strong>Как формируются выплаты</strong>
            <p>
                Планируется автоматическое формирование выплат
                за предыдущую календарную неделю каждое воскресенье в 06:00.
            </p>
            <p>
                Ручной пересчёт нужен только в исключительных случаях:
                например, после исправления данных об уроках.
            </p>
        </div>

        <button class="generate-payments-btn" id="generate-payments-btn">
            Пересчитать выплаты за прошлую неделю
        </button>
    `;

        this.setupPaymentElements();
    }


    setupPaymentElements() {
        document.querySelectorAll('.pay-btn:not([disabled])').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                const paymentId = e.currentTarget.dataset.paymentId;
                await this.processPayment(paymentId);
            });
        });

        const self = this;

        document.querySelector('.payments-list')?.addEventListener('click', async function (e) {
            const retryButton = e.target.closest('.retry-payment-btn');

            if (retryButton) {
                const teacherId = retryButton.dataset.teacherId;
                const weekStart = retryButton.dataset.weekStart;

                retryButton.disabled = true;
                retryButton.textContent = 'Генерация...';

                try {
                    const response = await fetch(
                        `/payments/retry/${teacherId}/${weekStart}/`,
                        {
                            method: 'POST',
                            headers: {
                                'X-CSRFToken': document.querySelector(
                                    '[name=csrfmiddlewaretoken]'
                                )?.value || self.getCsrfToken(),
                            },
                        }
                    );

                    const result = await response.json();

                    if (!response.ok || result.status !== 'success') {
                        throw new Error(result.message || 'Ошибка генерации выплаты');
                    }

                    await self.loadPaymentsData();

                } catch (error) {
                    console.error('Ошибка повторной генерации:', error);
                    alert(error.message);
                    retryButton.disabled = false;
                    retryButton.textContent = 'Повторить генерацию';
                }

                return;
            }

            const teacherLink = e.target.closest('.teacher-link');

            if (teacherLink) {
                const teacherName = teacherLink.textContent;
                const teacherManager = new TeachersModal();
                const teacherId = teacherLink.dataset.teacherId;
                const userId = teacherLink.dataset.userId;

                self.close();
                teacherManager.showTeacherSchedule(teacherId, userId);
                teacherManager.showSchedulePanel(teacherName);

                teacherLink.classList.add('clicked');
                setTimeout(() => teacherLink.classList.remove('clicked'), 200);
            }
        });
    }

    getCsrfToken() {
        return document.cookie
            .split('; ')
            .find(row => row.startsWith('csrftoken='))
            ?.split('=')[1];
    }

    async processPayment(paymentId) {
        // Находим кнопку по ID платежа
        const btn = document.querySelector(`button.pay-btn[data-payment-id="${paymentId}"]`);
        const payment = document.querySelector(`div.payment-item[data-payment-id="${paymentId}"]`);

        if (!payment) {
            console.error(`Платёж ${paymentId} не найден на экране`);
            return;
        }

        if (btn.disabled) {
            console.warn(`Платёж ${paymentId} уже обработан`);
            return;
        }

        if (!confirm('Вы уверены, что хотите провести оплату?')) {
            return;
        }

        try {
            // Блокируем кнопку
            btn.disabled = true;
            btn.innerHTML = '<span class="spinner"></span> Обработка...';

            // Отправляем запрос
            const response = await fetch(`/api/payments/${paymentId}/pay/`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-CSRFToken': repository.csrfToken,
                },
                credentials: 'include'
            });

            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }

            const result = await response.json();

            if (result.success) {
                console.log("успех")
                // Обновляем кнопку
                btn.disabled = true;
                btn.innerHTML = '✓ Оплачено';
                btn.classList.add('paid');

                // Обновляем статус в интерфейсе
                const statusElement = payment.querySelector('.payment-status');
                if (statusElement) {
                    console.log("найдено")
                    statusElement.textContent = 'Оплачено';
                    statusElement.className = 'payment-status paid';
                } else {
                    console.log("Элементы не найдены, но платеж проведен")
                }

                showNotification('Платёж успешно проведён', 'success');
            } else {
                throw new Error(result.message || 'Неизвестная ошибка оплаты');
            }
        } catch (error) {
            console.error('Ошибка оплаты:', error);
            btn.disabled = false;
            btn.textContent = 'Оплатить';
            showNotification(error.message, 'error');
        }
    }
}