# PDF Editor. Инструкции для агентов

Исполняемый код редактора находится в `editor.mjs`, структура интерфейса и встроенные настройки — в `index.html`. Примеры и допустимые настройки находятся в `config.json` и `config-schema.json`. Публичный артефакт строится в `.pages/pdf-editor/` и публикуется по пути `/pdf-editor/`.

- Перед ревью и правкой выберите затронутые требования `E-Fxx`, `E-Nxx` и `QA-Nxx`. [Спецификация](docs/specification.md) · [Общие требования](docs/common-requirements.md) · [Карта функций](docs/function-map.md)
- Для поиска и исправления дефектов используйте [Review & Remediation Rules](docs/review-and-remediation.md).
- Для приёмки, тестов и подтверждения публикации используйте [Validation & Verification Rules](docs/validation-and-verification.md).
- Сценарии по требованиям перечислены в `tests/requirements-app.json` и `tests/requirements-common.json`. Команды и формат машинных доказательств описаны в [протоколе тестов](docs/test-evidence.md).

В отчёте указывайте ревизию, проверенные требования, фактические результаты и открытые вопросы. Сохраняйте 100% функций, строк, операторов и исходов ветвей собственного браузерного кода по Istanbul.
