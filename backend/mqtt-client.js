import mqtt from 'mqtt';
import dotenv from 'dotenv';
import db from './db.js';

dotenv.config();

// handles all mqtt messages from the ESP32
class MQTTClient {
  constructor(notificationHandler) {
    this.notificationHandler = notificationHandler;
    this.client = null;
    this.currentGameId = null; // tracks current live game
  }

  connect() {
    this.client = mqtt.connect(process.env.MQTT_BROKER);

    this.client.on('connect', () => {
      console.log('mqtt connected lets goo');
      this.client.subscribe(process.env.MQTT_TOPIC, (err) => {
        if (err) {
          console.error('sub failed:', err);
        } else {
          console.log(`subscibed to ${process.env.MQTT_TOPIC}`);
        }
      });
    });

    this.client.on('message', async (topic, message) => {
      try {
        const data = JSON.parse(message.toString());
        await this.handleMessage(data);
      } catch (error) {
        console.error('cant parse msg:', error);
      }
    });

    this.client.on('error', (error) => {
      console.error('mqtt err:', error);
    });
  }

  async handleMessage(data) {
    const { type, payload } = data;

    // route to correct handler based on event type
    switch (type) {
      case 'game_start':
        await this.handleGameStart(payload);
        break;
      case 'goal':
        await this.handleGoal(payload);
        break;
      case 'yellow_card':
      case 'red_card':
        await this.handleCard(payload);
        break;
      case 'substitution':
        await this.handleSubstitution(payload);
        break;
      case 'half_time':
      case 'full_time':
        await this.handleGameStatus(payload);
        break;
      default:
        console.log('unknown type:', type);
    }
  }

  async handleGameStart(payload) {
    const { home_team, away_team, start_time } = payload;

    const result = await db.query(
      `INSERT INTO games (home_team, away_team, status, start_time)
       VALUES ($1, $2, 'live', $3)
       RETURNING id`,
      [home_team, away_team, start_time || new Date()]
    );

    this.currentGameId = result.rows[0].id;

    this.notificationHandler({
      type: 'game_start',
      message: `${home_team} vs ${away_team} on NOW!`,
      gameId: this.currentGameId,
      data: payload
    });
  }

  async handleGoal(payload) {
    const { team, player_name, minute, assist_by } = payload;

    // IMPORTANT: make sure we have a game id before updating score
    if (!this.currentGameId) {
      await this.getCurrentGame();
    }

    // increment score for the team that scored
    await db.query(
      `UPDATE games
       SET ${team === 'home' ? 'home_score' : 'away_score'} = ${team === 'home' ? 'home_score' : 'away_score'} + 1
       WHERE id = $1`,
      [this.currentGameId]
    );

    const eventResult = await db.query(
      `INSERT INTO game_events (game_id, event_type, team, player_name, minute, description)
       VALUES ($1, 'goal', $2, $3, $4, $5)
       RETURNING id`,
      [this.currentGameId, team, player_name, minute, assist_by ? `Assisted by ${assist_by}` : null]
    );

    const gameResult = await db.query(
      'SELECT home_team, away_team, home_score, away_score FROM games WHERE id = $1',
      [this.currentGameId]
    );

    const game = gameResult.rows[0];

    this.notificationHandler({
      type: 'goal',
      message: `GOAL! ${player_name} scores for ${team === 'home' ? game.home_team : game.away_team}!`,
      gameId: this.currentGameId,
      data: {
        ...payload,
        score: `${game.home_score} - ${game.away_score}`
      }
    });
  }

  async handleCard(payload) {
    const { team, player_name, minute, card_type } = payload;

    if (!this.currentGameId) {
      await this.getCurrentGame();
    }

    await db.query(
      `INSERT INTO game_events (game_id, event_type, team, player_name, minute)
       VALUES ($1, $2, $3, $4, $5)`,
      [this.currentGameId, card_type, team, player_name, minute]
    );

    const gameResult = await db.query(
      'SELECT home_team, away_team FROM games WHERE id = $1',
      [this.currentGameId]
    );

    const game = gameResult.rows[0];

    this.notificationHandler({
      type: card_type,
      message: `${card_type.toUpperCase().replace('_', ' ')} for ${player_name} (${team === 'home' ? game.home_team : game.away_team})`,
      gameId: this.currentGameId,
      data: payload
    });
  }

  async handleSubstitution(payload) {
    const { team, player_in, player_out, minute } = payload;

    if (!this.currentGameId) {
      await this.getCurrentGame();
    }

    await db.query(
      `INSERT INTO game_events (game_id, event_type, team, minute, description)
       VALUES ($1, 'substitution', $2, $3, $4)`,
      [this.currentGameId, team, minute, `${player_in} ON, ${player_out} OFF`]
    );

    const gameResult = await db.query(
      'SELECT home_team, away_team FROM games WHERE id = $1',
      [this.currentGameId]
    );

    const game = gameResult.rows[0];

    this.notificationHandler({
      type: 'substitution',
      message: `Substitution: ${player_in} replaces ${player_out} (${team === 'home' ? game.home_team : game.away_team})`,
      gameId: this.currentGameId,
      data: payload
    });
  }

  async handleGameStatus(payload) {
    const { status } = payload;

    if (!this.currentGameId) {
      await this.getCurrentGame();
    }

    if (status === 'full_time') {
      await db.query(
        `UPDATE games SET status = 'finished', end_time = $1 WHERE id = $2`,
        [new Date(), this.currentGameId]
      );
    } else if (status === 'half_time') {
      await db.query(
        `INSERT INTO game_events (game_id, event_type, minute) VALUES ($1, 'half_time', 45)`,
        [this.currentGameId]
      );
    }

    const gameResult = await db.query(
      'SELECT home_team, away_team, home_score, away_score FROM games WHERE id = $1',
      [this.currentGameId]
    );

    const game = gameResult.rows[0];

    this.notificationHandler({
      type: status,
      message: status === 'half_time'
        ? `Half Time: ${game.home_team} ${game.home_score} - ${game.away_score} ${game.away_team}`
        : `Full Time: ${game.home_team} ${game.home_score} - ${game.away_score} ${game.away_team}`,
      gameId: this.currentGameId,
      data: payload
    });
  }

  async getCurrentGame() {
    const result = await db.query(
      `SELECT id FROM games WHERE status = 'live' ORDER BY created_at DESC LIMIT 1`
    );

    if (result.rows.length > 0) {
      this.currentGameId = result.rows[0].id;
    }
  }

  disconnect() {
    if (this.client) {
      this.client.end();
    }
  }
}

export default MQTTClient;
