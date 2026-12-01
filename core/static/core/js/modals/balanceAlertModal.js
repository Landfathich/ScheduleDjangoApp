import {Modal} from './modal.js';
import {repository} from "../app.js";

export class BalanceAlertModal extends Modal {
    constructor(options = {}) {
        super({
            title: 'Клиенты с низким балансом',
            modalClass: 'balance-alert-modal',
            modalContentClass: 'balance-alert-modal-content',
            ...options
        });

        this.loadClientsData();
    }

    async loadClientsData() {
        try {
            const data = await repository.loadLowBalanceClients();

            if (data && data.clients) {
                this.displayClients(data.clients);
            } else {
                console.error('Не удалось загрузить данные клиентов');
            }
        } catch (error) {
            console.error('Ошибка при загрузке клиентов:', error);
        }
    }

    displayClients(clients) {
        const negativeBalance = clients.filter(c => c.balance < 0);
        const zeroBalance = clients.filter(c => c.balance === 0);
        const lowBalance = clients.filter(c => c.balance === 1);

        const sections = [
            {
                title: 'Отрицательный баланс',
                className: 'negative-balance',
                clients: negativeBalance
            },
            {
                title: 'Нулевой баланс',
                className: 'zero-balance',
                clients: zeroBalance
            },
            {
                title: 'Остался 1 урок',
                className: 'low-balance',
                clients: lowBalance
            }
        ];

        const visibleSections = sections.filter(section => section.clients.length > 0);

        if (visibleSections.length === 0) {
            this.updateContent(`
                <div class="balance-alert-empty">
                    Нет клиентов с низким балансом
                </div>
            `);
            return;
        }

        const sectionsHTML = visibleSections.map(section => `
            <div class="balance-section ${section.className}">
                <h3>${section.title} (${section.clients.length})</h3>
                ${this.renderClientsList(section.clients)}
            </div>
        `).join('');

        this.updateContent(`
            <div class="balance-alert-container horizontal-layout sections-${visibleSections.length}">
                ${sectionsHTML}
            </div>
        `);
    }

    renderClientsList(clients) {
        return clients.map(client => `
        <div class="client-card" data-client-id="${client.id}">
            <div class="client-info">
                <h4>${client.name}</h4>

                ${client.children && client.children.length > 0 ? `
                    <div class="client-children">
                        <span class="client-detail-label">Дети:</span>
                        <span>${client.children.map(child => child.name).join(', ')}</span>
                    </div>
                ` : ''}

                <div class="client-details">
                    ${client.phone ? `
                        <div class="client-phone">
                            <span>${client.phone}</span>
                        </div>
                    ` : ''}

                    ${client.phone_note ? `
                        <div class="client-phone-note">
                            ${client.phone_note}
                        </div>
                    ` : ''}
                </div>
            </div>

            <div class="client-actions">
                <a class="contact-btn client-page-btn"
                   href="/clients/${client.id}/"
                   target="_blank"
                   rel="noopener noreferrer">
                    Клиент
                </a>

                <a class="admin-link"
                   href="/admin/core/client/${client.id}/change/"
                   target="_blank"
                   rel="noopener noreferrer"
                   title="Открыть в админке">
                    ⚙️
                </a>
            </div>
        </div>
    `).join('');
    }
}