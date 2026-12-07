export class LessonCreationModal {
    constructor(repository, calendarManager) {
        this.repository = repository;
        this.calendarManager = calendarManager;

        this.modal = document.getElementById('lesson-creation-modal');
        this.form = document.getElementById('lesson-creation-form');

        this.clientSearch = document.getElementById('creation-client-search');
        this.clientResults = document.getElementById('creation-client-results');
        this.selectedClientId = null;

        this.studentSelect = document.getElementById('creation-student');

        this.closeButton = document.getElementById('lesson-creation-close');
        this.cancelButton = document.getElementById('lesson-creation-cancel');
        this.lessonTypeSelect = document.getElementById('creation-lesson-type');

        this.existingClientSection = document.getElementById('creation-existing-client-section');
        this.newClientSection = document.getElementById('creation-new-client-section');
        this.recurringSection = document.getElementById('creation-recurring-section');

        this.scheduleContainer = document.getElementById('creation-schedule-container');
        this.addScheduleButton = document.getElementById('creation-add-schedule');
        this.scheduleData = [];

        this.demoClientMode = document.getElementById('creation-demo-client-mode');
        this.clientModeSelect = document.getElementById('creation-client-mode');

        this.clients = [];

        this.bindEvents();
    }

    bindEvents() {
        this.closeButton.addEventListener('click', () => this.close());
        this.cancelButton.addEventListener('click', () => this.close());

        this.modal.addEventListener('click', (event) => {
            if (event.target === this.modal) {
                this.close();
            }
        });

        document.addEventListener('keydown', (event) => {
            if (event.key === 'Escape' && this.modal.style.display !== 'none') {
                this.close();
            }
        });

        this.lessonTypeSelect.addEventListener('change', () => {
            this.updateFormSections();
        });

        this.clientSearch.addEventListener('input', () => {
            this.searchClients();
        });

        this.clientResults.addEventListener('click', (event) => {
            const result = event.target.closest('[data-client-id]');

            if (!result) return;

            this.selectClient(Number(result.dataset.clientId));
        });

        this.form.addEventListener('submit', (event) => {
            event.preventDefault();
            this.submitForm();
        });

        this.clientModeSelect.addEventListener('change', () => {
            this.updateFormSections();
        });

        this.addScheduleButton.addEventListener('click', () => {
            this.addScheduleItem();
        });

        this.scheduleContainer.addEventListener('change', (event) => {
            this.handleScheduleChange(event);
        });

        this.scheduleContainer.addEventListener('click', (event) => {
            const button = event.target.closest('.schedule-delete');

            if (!button) return;

            this.deleteScheduleItem(Number(button.dataset.index));
        });
    }

    async open({teacherId, teacherName, date, time} = {}) {
        this.form.reset();
        await this.loadClients();

        document.getElementById('creation-date').value = date || '';
        document.getElementById('creation-time').value = time
            ? `${time.slice(0, 5)}:00`
            : '';

        const teacherInfo = document.getElementById('creation-teacher-info');
        const scheduleTeacherName = document
            .getElementById('schedule-info-text-name')
            ?.textContent.trim();

        teacherInfo.textContent =
            `${scheduleTeacherName} (ID преподавателя: ${teacherId})`;

        this.teacherId = teacherId;

        this.updateFormSections();
        this.modal.style.display = 'flex';
    }

    close() {
        this.modal.style.display = 'none';
    }

    async submitForm() {
        if (this.isSubmitting) return;

        const lessonType = this.lessonTypeSelect.value;
        const clientMode = this.clientModeSelect.value;

        const date = document.getElementById('creation-date').value;
        const time = document.getElementById('creation-time').value;
        const course = document.getElementById('creation-course').value;

        if (!lessonType || !this.teacherId || !date || !time || !course) {
            showNotification('Заполните обязательные поля', 'error');
            return;
        }

        let schedule = [];

        if (lessonType === 'recurring') {
            if (this.scheduleData.length === 0) {
                showNotification('Добавьте хотя бы одно время в расписание', 'error');
                return;
            }

            const scheduleKeys = this.scheduleData.map(
                item => `${item.day}-${item.time}`
            );

            if (new Set(scheduleKeys).size !== scheduleKeys.length) {
                showNotification('В расписании есть повторяющиеся записи', 'error');
                return;
            }

            schedule = this.scheduleData;
        }

        const isNewDemoClient = lessonType === 'demo' && clientMode === 'new';

        let studentId = this.studentSelect.value;
        const extraData = {};

        if (isNewDemoClient) {
            extraData.client_mode = 'new';
            extraData.parent_name = document.getElementById('creation-parent-name').value.trim();
            extraData.source = document.getElementById('creation-source').value;
            extraData.phone = document.getElementById('creation-phone').value.trim();
            extraData.email = document.getElementById('creation-email').value.trim();
            extraData.client_notes = document.getElementById('creation-client-notes').value.trim();
            extraData.student_name = document.getElementById('creation-student-name').value.trim();
            extraData.student_age = document.getElementById('creation-student-age').value;

            if (
                !extraData.parent_name ||
                !extraData.source ||
                !extraData.student_name
            ) {
                showNotification('Укажите имя родителя, источник и имя ученика', 'error');
                return;
            }

            studentId = null;

        } else {
            if (!this.selectedClientId || !studentId) {
                showNotification('Выберите клиента и ученика', 'error');
                return;
            }

            extraData.client_mode = 'existing';
        }

        try {
            this.isSubmitting = true;

            await this.repository.createLesson(
                date,
                time,
                this.teacherId,
                studentId ? Number(studentId) : null,
                course,
                lessonType,
                schedule,
                extraData
            );

            showNotification(
                lessonType === 'demo'
                    ? 'Вводный урок успешно создан'
                    : lessonType === 'recurring'
                        ? 'Постоянное расписание успешно создано'
                        : 'Урок успешно создан',
                'success'
            );

            this.close();
            await this.calendarManager.loadSchedule(this.teacherId);

        } catch (error) {
            console.error('Ошибка создания урока:', error);
            showNotification('Не удалось создать урок', 'error');
        } finally {
            this.isSubmitting = false;
        }
    }

    addScheduleItem() {
        this.scheduleData.push({
            day: 'monday',
            time: '10:00'
        });

        this.renderSchedule();
    }

    renderSchedule() {
        this.scheduleContainer.innerHTML = '';

        this.scheduleData.forEach((item, index) => {
            const row = document.createElement('div');
            row.className = 'creation-schedule-item';

            row.innerHTML = `
            <select class="schedule-day" data-index="${index}">
                <option value="monday" ${item.day === 'monday' ? 'selected' : ''}>Понедельник</option>
                <option value="tuesday" ${item.day === 'tuesday' ? 'selected' : ''}>Вторник</option>
                <option value="wednesday" ${item.day === 'wednesday' ? 'selected' : ''}>Среда</option>
                <option value="thursday" ${item.day === 'thursday' ? 'selected' : ''}>Четверг</option>
                <option value="friday" ${item.day === 'friday' ? 'selected' : ''}>Пятница</option>
                <option value="saturday" ${item.day === 'saturday' ? 'selected' : ''}>Суббота</option>
                <option value="sunday" ${item.day === 'sunday' ? 'selected' : ''}>Воскресенье</option>
            </select>

            <select class="schedule-time" data-index="${index}">
                ${Array.from({length: 24}, (_, hour) => {
                const time = `${String(hour).padStart(2, '0')}:00`;

                return `
                        <option value="${time}" ${item.time === time ? 'selected' : ''}>
                            ${time}
                        </option>
                    `;
            }).join('')}
            </select>

            <button type="button" class="schedule-delete" data-index="${index}">
                ×
            </button>
        `;

            this.scheduleContainer.appendChild(row);
        });
    }

    handleScheduleChange(event) {
        const index = Number(event.target.dataset.index);

        if (event.target.classList.contains('schedule-day')) {
            this.scheduleData[index].day = event.target.value;
        }

        if (event.target.classList.contains('schedule-time')) {
            this.scheduleData[index].time = event.target.value;
        }

        const hasDuplicates = this.scheduleData.some((item, i) =>
            i !== index &&
            item.day === this.scheduleData[index].day &&
            item.time === this.scheduleData[index].time
        );

        if (hasDuplicates) {
            showNotification('Такое время уже добавлено', 'error');
            this.renderSchedule();
            return;
        }
    }

    deleteScheduleItem(index) {
        this.scheduleData.splice(index, 1);
        this.renderSchedule();
    }


    searchClients() {
        const query = this.clientSearch.value.trim().toLocaleLowerCase('ru');

        this.selectedClientId = null;
        this.studentSelect.disabled = true;
        this.studentSelect.innerHTML = '<option value="">Сначала выберите клиента</option>';

        this.clientResults.innerHTML = '';

        if (!query) return;

        const matches = this.clients.filter(client => {
            const clientMatch = client.name.toLocaleLowerCase('ru').includes(query);

            const studentMatch = client.students.some(student =>
                student.name.toLocaleLowerCase('ru').includes(query)
            );

            return clientMatch || studentMatch;
        });

        matches.forEach(client => {
            const result = document.createElement('button');
            result.type = 'button';
            result.dataset.clientId = client.id;
            result.className = 'client-search-result';

            const name = document.createElement('strong');
            name.textContent = `${client.name} (#${client.id})`;

            const students = document.createElement('span');
            students.textContent = client.students.length
                ? `Ученики: ${client.students.map(student => student.name).join(', ')}`
                : 'Нет учеников';

            result.append(name, students);
            this.clientResults.appendChild(result);
        });

        if (!matches.length) {
            this.clientResults.textContent = 'Ничего не найдено';
        }
    }

    selectClient(clientId) {
        const client = this.clients.find(item => item.id === clientId);

        if (!client) return;

        this.selectedClientId = clientId;
        this.clientSearch.value = `${client.name} (#${client.id})`;
        this.clientResults.innerHTML = '';

        this.studentSelect.innerHTML = '';

        if (!client.students.length) {
            this.studentSelect.disabled = true;
            this.studentSelect.innerHTML = '<option value="">Нет учеников</option>';
            return;
        }

        if (client.students.length === 1) {
            const student = client.students[0];

            const option = document.createElement('option');
            option.value = student.id;
            option.textContent = student.name;
            option.selected = true;

            this.studentSelect.appendChild(option);
            this.studentSelect.disabled = false;
            return;
        }

        this.studentSelect.disabled = false;
        this.studentSelect.innerHTML = '<option value="">Выберите ученика</option>';

        client.students.forEach(student => {
            const option = document.createElement('option');
            option.value = student.id;
            option.textContent = student.name;
            this.studentSelect.appendChild(option);
        });
    }

    async loadClients() {
        try {
            this.clients = await this.repository.getClients();

            this.clientSearch.value = '';
            this.clientResults.innerHTML = '';
            this.selectedClientId = null;
            this.studentSelect.innerHTML = '<option value="">Сначала выберите клиента</option>';
            this.studentSelect.disabled = true;
        } catch (error) {
            console.error('Ошибка загрузки клиентов:', error);
            showNotification('Не удалось загрузить список клиентов', 'error');
        }
    }

    updateFormSections() {
        const lessonType = this.lessonTypeSelect.value;
        const isDemo = lessonType === 'demo';
        const isRecurring = lessonType === 'recurring';
        const isNewClient = this.clientModeSelect.value === 'new';

        this.recurringSection.style.display =
            isRecurring ? 'block' : 'none';

        this.demoClientMode.style.display =
            isDemo ? 'block' : 'none';

        this.newClientSection.style.display =
            isDemo && isNewClient ? 'block' : 'none';

        this.existingClientSection.style.display =
            !isDemo || !isNewClient ? 'block' : 'none';
    }
}
