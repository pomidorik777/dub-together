# DUB. — игра озвучки для компании

Веб-игра в стиле Dub Together: игроки смотрят сцену без звука, придумывают реплику или записывают голос, а затем переходят к следующему раунду.

## Запуск локально

Проект не требует сборки и зависимостей. Открой `index.html` в браузере или запусти любой статический сервер:

```bash
python -m http.server 8000
```

После этого перейди на http://localhost:8000.

## Публикация через GitHub CLI

1. В терминале перейди в папку проекта:

```bash
cd путь/к/kvest
```

2. Создай репозиторий и отправь файлы на GitHub:

```bash
git init
git add .
git commit -m "Create DUB game"
gh auth login
gh repo create dub-together --public --source=. --remote=origin --push
```

3. Включи GitHub Pages:

```bash
gh api --method POST repos/ТВОЙ_ЛОГИН/dub-together/pages -f source[branch]=main -f source[path]=/
```

Сайт будет доступен по адресу `https://ТВОЙ_ЛОГИН.github.io/dub-together/`. Иногда GitHub Pages активируется несколько минут.

## Важно

Сейчас это одностраничная версия для игры на одном устройстве: комнаты, игроки и раунды работают в браузере. Для настоящей игры с друзьями через интернет потребуется сервер WebSocket и синхронизация комнат.
