const API_URL = 'http://localhost:3000/api';
const WS_URL = 'ws://localhost:3000';

let ws;
let reconnectInterval;
const notifications = []; // store all notifs for display

const elements = {
    connectionStatus: document.getElementById('connectionStatus'),
    statusIndicator: document.querySelector('.status-indicator'),
    statusText: document.querySelector('.status-text'),
    liveGame: document.getElementById('liveGame'),
    notificationsList: document.getElementById('notificationsList'),
    gamesList: document.getElementById('gamesList'),
    notificationToast: document.getElementById('notificationToast')
};

function connectWebSocket() {
    ws = new WebSocket(WS_URL);

    ws.onopen = () => {
        console.log('ws connected');
        updateConnectionStatus(true);
        if (reconnectInterval) {
            clearInterval(reconnectInterval);
            reconnectInterval = null;
        }
    };

    ws.onmessage = (event) => {
        const notification = JSON.parse(event.data);
        handleNotification(notification);
    };

    ws.onclose = () => {
        console.log('ws closed');
        updateConnectionStatus(false);
        if (!reconnectInterval) {
            reconnectInterval = setInterval(() => {
                console.log('trying to reconect...');
                connectWebSocket();
            }, 5000);
        }
    };

    ws.onerror = (error) => {
        console.error('ws err:', error);
    };
}

function updateConnectionStatus(connected) {
    if (connected) {
        elements.statusIndicator.classList.add('connected');
        elements.statusIndicator.classList.remove('disconnected');
        elements.statusText.textContent = 'Connected';
    } else {
        elements.statusIndicator.classList.remove('connected');
        elements.statusIndicator.classList.add('disconnected');
        elements.statusText.textContent = 'Disconnected';
    }
}

function handleNotification(notification) {
    notifications.unshift(notification);
    if (notifications.length > 50) {
        notifications.pop(); // dont let it get too big
    }

    showToast(notification);
    updateNotificationsList();

    // refresh live game when score changes
    if (notification.type === 'goal' || notification.type === 'game_start' ||
        notification.type === 'half_time' || notification.type === 'full_time') {
        fetchLiveGame();
    }
}

function showToast(notification) {
    elements.notificationToast.textContent = notification.message;
    elements.notificationToast.classList.add('show');

    setTimeout(() => {
        elements.notificationToast.classList.remove('show');
    }, 4000);
}

function updateNotificationsList() {
    elements.notificationsList.innerHTML = '';

    notifications.forEach(notification => {
        const item = document.createElement('div');
        item.className = `notification-item ${notification.type}`;

        const message = document.createElement('div');
        message.className = 'notification-message';
        message.textContent = notification.message;

        const time = document.createElement('div');
        time.className = 'notification-time';
        time.textContent = new Date().toLocaleTimeString();

        item.appendChild(message);
        item.appendChild(time);
        elements.notificationsList.appendChild(item);
    });
}

async function fetchLiveGame() {
    try {
        const response = await fetch(`${API_URL}/live`);
        const game = await response.json();

        if (game) {
            displayLiveGame(game);
        } else {
            elements.liveGame.innerHTML = `
                <div class="no-game">
                    <p>No live game at the moment</p>
                </div>
            `;
        }
    } catch (error) {
        console.error('cant get live game:', error);
    }
}

function displayLiveGame(game) {
    const eventsHtml = game.recentEvents && game.recentEvents.length > 0
        ? `
            <div class="recent-events">
                <h3>Recent Events</h3>
                ${game.recentEvents.map(event => `
                    <div class="event-item">
                        <div class="event-content">
                            <div class="event-icon ${event.event_type}">
                                ${getEventIcon(event.event_type)}
                            </div>
                            <span>${formatEventDescription(event)}</span>
                        </div>
                        <span class="event-time">${event.minute}'</span>
                    </div>
                `).join('')}
            </div>
        `
        : '';

    elements.liveGame.innerHTML = `
        <div class="game-display">
            <div class="scoreboard">
                <div class="team">
                    <div class="team-name">${game.home_team}</div>
                    <div class="team-score">${game.home_score}</div>
                </div>
                <div class="score-separator">-</div>
                <div class="team">
                    <div class="team-name">${game.away_team}</div>
                    <div class="team-score">${game.away_score}</div>
                </div>
            </div>
            <div class="game-status">
                ${game.status === 'live' ? 'LIVE' : game.status.toUpperCase()}
            </div>
            ${eventsHtml}
        </div>
    `;
}

function getEventIcon(eventType) {
    const icons = {
        goal: '⚽',
        yellow_card: '🟨',
        red_card: '🟥',
        substitution: '🔄',
        half_time: '⏸️',
        full_time: '⏹️'
    };
    return icons[eventType] || '•';
}

function formatEventDescription(event) {
    switch (event.event_type) {
        case 'goal':
            return `${event.player_name} scored!${event.description ? ' ' + event.description : ''}`;
        case 'yellow_card':
        case 'red_card':
            return `${event.player_name} - ${event.event_type.replace('_', ' ')}`;
        case 'substitution':
            return event.description;
        case 'half_time':
            return 'Half Time';
        case 'full_time':
            return 'Full Time';
        default:
            return event.description || event.event_type;
    }
}

async function fetchRecentGames() {
    try {
        const response = await fetch(`${API_URL}/games`);
        const games = await response.json();

        elements.gamesList.innerHTML = '';

        games.forEach(game => {
            const card = document.createElement('div');
            card.className = 'game-card';

            const date = new Date(game.created_at).toLocaleDateString();

            card.innerHTML = `
                <div class="game-card-header">
                    <div class="game-date">${date}</div>
                    <div class="game-status-badge ${game.status}">${game.status}</div>
                </div>
                <div class="game-card-score">
                    <div class="game-card-team">
                        <div class="game-card-team-name">${game.home_team}</div>
                        <div class="game-card-team-score">${game.home_score}</div>
                    </div>
                    <div class="score-separator">-</div>
                    <div class="game-card-team">
                        <div class="game-card-team-name">${game.away_team}</div>
                        <div class="game-card-team-score">${game.away_score}</div>
                    </div>
                </div>
            `;

            elements.gamesList.appendChild(card);
        });
    } catch (error) {
        console.error('cant get games:', error);
    }
}

// startup
connectWebSocket();
fetchLiveGame();
fetchRecentGames();

// poll for updates every 30s and 60s
setInterval(fetchLiveGame, 30000);
setInterval(fetchRecentGames, 60000);
