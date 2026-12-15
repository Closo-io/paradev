export type Role = "coordinator" | "lead" | "session";
export type Scene =
	| "inbox"
	| "handoff"
	| "tree"
	| "timeline"
	| "clock"
	| "workspace"
	| "review"
	| "artifact"
	| "tracker"
	| "alert";
export interface Chapter {
	scene: Scene;
	title: string;
	body: string;
	prompt: string;
	labels: [string, string, string];
}

export function guideRole(kind?: string | null): Role {
	if (kind === "company_lead") return "coordinator";
	if (kind === "project_lead") return "lead";
	return "session";
}

export function chapters(role: Role, ru: boolean): Chapter[] {
	const l = (a: string, b: string) => (ru ? a : b);
	const handoff: Chapter = {
		scene: "handoff",
		title: l("Как передать большую задачу", "Hand off a project-wide task"),
		body: l(
			"В меню «…» исходной сессии выберите «Передать координатору». Укажите цель и ожидаемый результат. Заявка появится на доске. В этом же меню можно проверить ответ и уточнить детали.",
			"Choose “Send to coordinator” from the source session’s … menu. State the goal and expected result. The request lands on the board. Reopen that menu to check the reply and clarify details.",
		),
		prompt: l(
			"Сведи три проекта к единому плану релиза. Нужны ответственные, зависимости и дата решения по каждому риску. Сначала покажи план.",
			"Unify the release plan across three projects. List owners, dependencies and a decision date for each risk. Show the plan first.",
		),
		labels: [
			l("Сессия", "Session"),
			l("Заявка", "Request"),
			l("Решение", "Decision"),
		],
	};
	const branches: Chapter = {
		scene: "tree",
		title: l("Одна цель, несколько веток", "One goal, several branches"),
		body: l(
			"Оставьте в родительской сессии цель и решения. Для отдельных частей заведите подсессии. Уже начали работу в другом чате? В его меню выберите «Вложить под сессию» и найдите родителя по названию.",
			"Keep decisions and the goal in the parent session. Use child sessions for individual workstreams. For an existing chat, choose “Nest under session” in its menu and search for the parent.",
		),
		prompt: l(
			"Раздели выпуск кабинета на две независимые части. Для каждой укажи входные данные, критерий готовности и что вернуть в основную сессию.",
			"Split the dashboard release into two independent tasks. Define inputs, acceptance criteria and what to report back for each.",
		),
		labels: [l("Кабинет", "Dashboard"), "API", l("Интерфейс", "Interface")],
	};
	if (role === "coordinator")
		return [
			{
				scene: "inbox",
				title: l("С чего начать рабочий день", "Start the day with a review"),
				body: l(
					"Координатор видит проекты компании. Раскройте доску над чатом, чтобы перейти к заявке, цели или сессии, которая ждёт ответа. Для первого обзора попросите только диагностику.",
					"The coordinator sees projects across the company. Expand the board above the chat to open requests, goals and sessions waiting for input. Start with a review.",
				),
				prompt: l(
					"Проведи инвентаризацию сессий компании. Покажи, где ждут моего решения, где дубли и что давно не обновлялось. Дай три приоритета со ссылками. Пока ничего не меняй.",
					"Inventory company sessions. Find decisions, duplicates and stale work. Link the top three priorities. Make no changes.",
				),
				labels: [
					l("Проекты", "Projects"),
					l("В работе", "Running"),
					l("Ждут ответа", "Waiting"),
				],
			},
			handoff,
			{
				scene: "tree",
				title: l(
					"Как навести порядок в сессиях",
					"Organize sessions across projects",
				),
				body: l(
					"Сначала запросите карту направлений и список дублей. Сверьте будущих лид-агентов и спорные переносы. Утверждайте изменения группами, чтобы сохранить контекст команд.",
					"Start with an outline and a list of duplicates. Review proposed leads and uncertain moves. Approve small groups of changes to preserve team context.",
				),
				prompt: l(
					"Составь план реорганизации сессий по направлениям. Покажи текущего и нового родителя, причины переноса и зону ответственности каждого лид-агента. Жди подтверждения.",
					"Propose a new session tree. Include old and new parents, rationale and each lead’s scope. Wait for confirmation.",
				),
				labels: [
					l("Компания", "Company"),
					l("Продукт", "Product"),
					l("Платформа", "Platform"),
				],
			},
			{
				scene: "timeline",
				title: l("Как держать цель месяцами", "Track a goal over months"),
				body: l(
					"В «Целях» нажмите «+», задайте результат, срок и период проверок. Записывайте решения в историю цели. Снимки активности сохраняются между чатами и сами по себе не расходуют токены.",
					"In Goals, click + and set an outcome, deadline and review cadence. Record decisions in goal history. Activity snapshots persist between chats and do not spend model tokens.",
				),
				prompt: l(
					"За квартал хотим сократить очередь согласований вдвое. Предложи измеримую цель, еженедельную проверку и признак, что пора вмешаться.",
					"We want to halve pending approvals this quarter. Suggest a measurable goal, a weekly check and a trigger for escalation.",
				),
				labels: [
					l("Старт", "Start"),
					l("Неделя 1", "Week 1"),
					l("Квартал", "Quarter"),
				],
			},
			{
				scene: "clock",
				title: l("Когда будить координатора", "When to wake the coordinator"),
				body: l(
					"В будильнике рядом с «?» задайте часы, интервал, лимит и правила. Включите режим и сохраните. На работающем хосте модель проверит доску, ответит в чат и остановится до следующего раза. Каждый запуск расходует токены.",
					"Use the clock beside ? to set hours, interval, daily limit and rules. Enable and save. While the host runs, the model checks the board, replies in chat and waits until the next review. Each run uses tokens.",
				),
				prompt: l(
					"По текущей очереди предложи часы, интервал и три правила для автопроверок. Когда всё спокойно, нужен ответ в одну строку. Сохрани правила как черновик в настройках автопроверок.",
					"Using the queue, suggest hours, interval and three review rules. When all is quiet, reply in one line. Save your draft to the scheduled review settings.",
				),
				labels: [
					l("Пробуждение", "Wake"),
					l("Проверка", "Review"),
					l("Пауза", "Rest"),
				],
			},
		];
	if (role === "lead")
		return [
			{
				scene: "workspace",
				title: l("Лид-агент ведёт один проект", "A lead owns one project"),
				body: l(
					"Откройте лид-агента рядом с названием проекта. Здесь удобно сверять общий результат, видеть работу отдельных сессий и решать, какой блокер снять первым.",
					"Open the lead beside the project name. Use this chat to review progress across sessions and decide which blocker to resolve first.",
				),
				prompt: l(
					"Собери сводку по проекту. Что готово, что ждёт меня и какая одна задача сейчас сильнее всего влияет на релиз? Приведи источники.",
					"Review this project. What is done, what needs me and which task affects the release most? Include sources.",
				),
				labels: [
					l("Проект", "Project"),
					l("Лид-агент", "Project lead"),
					l("Сессии", "Sessions"),
				],
			},
			branches,
			{
				scene: "review",
				title: l("Как принять результат", "Review the result"),
				body: l(
					"Попросите сопоставить отчёты с критериями задачи. Проверьте изменения, тесты и ссылку на описание функции в Атласе. Если данных мало, верните конкретный вопрос в исходную сессию.",
					"Compare reports with acceptance criteria. Check the changes, tests and feature documentation in Atlas. Ask the source session for missing evidence.",
				),
				prompt: l(
					"Сверь отчёты по релизу с критериями приёмки. Для каждого пункта покажи проверку, ссылку на результат или точный вопрос исполнителю.",
					"Compare release reports with acceptance criteria. Show a test, evidence link or a specific question for the owner for each item.",
				),
				labels: [
					l("Изменения", "Changes"),
					l("Тесты", "Tests"),
					l("Атлас", "Atlas"),
				],
			},
			handoff,
		];
	return [
		{
			scene: "workspace",
			title: l("От задачи до результата", "From task to result"),
			body: l(
				"Сессия живёт в проекте. Выберите рабочую область, проверьте подключённые репозитории в меню «…» и задайте границы работы. Лид-агент сможет сверить её статус с остальными сессиями проекта.",
				"Each session belongs to a project. Choose a workspace, review connected repositories in … and set boundaries. Your project lead can check its status alongside related work.",
			),
			prompt: l(
				"Проверь, почему поиск теряет фильтр после возврата. Сначала воспроизведи проблему и назови затронутые файлы. Дождись моего решения перед правками.",
				"Find out why search loses filters on return. Reproduce it and list affected files. Wait for my decision before editing.",
			),
			labels: [
				l("Задача", "Task"),
				l("Сессия", "Session"),
				l("Результат", "Result"),
			],
		},
		branches,
		{
			scene: "artifact",
			title: l("Как сохранить результат для команды", "Save a team artifact"),
			body: l(
				"Попросите агента оформить результат отдельной страницей. Откройте её в «Артефактах», проверьте содержимое и доступ перед отправкой ссылки. Страницу можно обновлять без поиска старого ответа в чате.",
				"Ask for a standalone page. Open it in Artifacts and check the content and access before sharing. You can update the page without tracking down an old chat answer.",
			),
			prompt: l(
				"Создай артефакт с планом релиза. Покажи этапы, владельцев, статус проверок и ссылки на задачи. Дай ссылку на страницу.",
				"Create a release plan artifact with milestones, owners, test status and task links. Return a page link.",
			),
			labels: [
				l("План релиза", "Release plan"),
				l("Проверки", "Checks"),
				l("Риски", "Risks"),
			],
		},
		{
			scene: "tracker",
			title: l(
				"Что синхронизируется с OpenProject",
				"What syncs with OpenProject",
			),
			body: l(
				"В «Задачах» откройте карточку OpenProject. Правки статуса, срока и исполнителя записываются в трекер. Текст в чате сам карточку не меняет. Для новой функции добавьте в задачу ссылку на статью в Атласе.",
				"Open an OpenProject task in Tasks. Changes to status, due date and assignee write back to the tracker. Chat text alone does not edit a task. Link the Atlas article for a new feature.",
			),
			prompt: l(
				"Сверь задачу OP-51 с изменениями в проекте. Предложи комментарий с результатом тестов и ссылкой на Атлас. Пока не публикуй.",
				"Check OP-51 against the project changes. Draft a comment with test results and an Atlas link. Do not publish it yet.",
			),
			labels: ["OP-51", l("В работе", "In progress"), l("Атлас", "Atlas")],
		},
		{
			scene: "alert",
			title: l("Как заметить новую задачу", "Catch new tasks"),
			body: l(
				"Если OpenProject подключён, клиент раз в минуту проверяет новые задачи активной компании. Первая загрузка проходит тихо. Нажмите «Открыть» в уведомлении, чтобы перейти к карточке или списку задач.",
				"When OpenProject is connected, the client checks the active company every minute. The initial load is silent. Choose Open in a notification to see the new task or task list.",
			),
			prompt: l(
				"Оцени новую задачу. Выпиши недостающие вводные, предложи первый шаг и отметь, если нужна помощь другого проекта.",
				"Review the new task. List missing details, suggest a first step and flag dependencies on other projects.",
			),
			labels: [
				"OpenProject",
				l("Новая задача", "New task"),
				l("Открыть", "Open"),
			],
		},
		handoff,
	];
}
