import express from 'express';
import db from './db.js';

const router = express.Router();

// all the api endpoints

router.get('/games', async (req, res) => {
  try {
    const result = await db.query(
      `SELECT * FROM games ORDER BY created_at DESC LIMIT 20`
    );
    res.json(result.rows);
  } catch (error) {
    console.error('err getting games:', error);
    res.status(500).json({ error: 'ARGH Failed to fetch games' });
  }
});

router.get('/games/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const result = await db.query('SELECT * FROM games WHERE id = $1', [id]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Game not found' });
    }

    res.json(result.rows[0]);
  } catch (error) {
    console.error('err getting game:', error);
    res.status(500).json({ error: 'Failed to fetch game' });
  }
});

router.get('/games/:id/events', async (req, res) => {
  try {
    const { id } = req.params;
    const result = await db.query(
      `SELECT * FROM game_events WHERE game_id = $1 ORDER BY created_at ASC`,
      [id]
    );
    res.json(result.rows);
  } catch (error) {
    console.error('err getting events:', error);
    res.status(500).json({ error: 'Failed to fetch game events' });
  }
});

router.get('/games/:id/stats', async (req, res) => {
  try {
    const { id } = req.params;
    const result = await db.query(
      `SELECT ps.*, p.name, p.jersey_number, p.position, p.team
       FROM player_stats ps
       JOIN players p ON ps.player_id = p.id
       WHERE ps.game_id = $1`,
      [id]
    );
    res.json(result.rows);
  } catch (error) {
    console.error('err getting stats:', error);
    res.status(500).json({ error: 'Failed to fetch player stats' });
  }
});

// gets the current live game - used by frontend
router.get('/live', async (req, res) => {
  try {
    const result = await db.query(
      `SELECT * FROM games WHERE status = 'live' ORDER BY start_time DESC LIMIT 1`
    );

    if (result.rows.length === 0) {
      return res.json(null);
    }

    const game = result.rows[0];
    // also grab recent events for the game
    const eventsResult = await db.query(
      `SELECT * FROM game_events WHERE game_id = $1 ORDER BY created_at DESC LIMIT 5`,
      [game.id]
    );

    res.json({
      ...game,
      recentEvents: eventsResult.rows
    });
  } catch (error) {
    console.error('err getting live game:', error);
    res.status(500).json({ error: 'Failed to fetch live game' });
  }
});

router.post('/players', async (req, res) => {
  try {
    const { name, jersey_number, position, team } = req.body;

    const result = await db.query(
      `INSERT INTO players (name, jersey_number, position, team)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [name, jersey_number, position, team]
    );

    res.status(201).json(result.rows[0]);
  } catch (error) {
    console.error('err creating player:', error);
    res.status(500).json({ error: 'Failed to create player' });
  }
});

router.get('/players', async (req, res) => {
  try {
    const result = await db.query('SELECT * FROM players ORDER BY team, jersey_number');
    res.json(result.rows);
  } catch (error) {
    console.error('err getting players:', error);
    res.status(500).json({ error: 'Failed to fetch players' });
  }
});

export default router;
