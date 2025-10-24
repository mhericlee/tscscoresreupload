import express from 'express';
import { WebSocketServer } from 'ws';
import cors from 'cors';
import dotenv from 'dotenv';
import http from 'http';
import MQTTClient from './mqtt-client.js';
import routes from './routes.js';

dotenv.config();

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server });

// keep track of all connected clients
const clients = new Set();

app.use(cors());
app.use(express.json());
app.use('/api', routes);

wss.on('connection', (ws) => {
  console.log('ws client connected');
  clients.add(ws);

  ws.on('close', () => {
    console.log('client left');
    clients.delete(ws);
  });

  ws.on('error', (error) => {
    console.error('ws err:', error);
    clients.delete(ws);
  });
});

// THIS IS IMPORTANT !!! broadcasts to ALL connected clients
// NOT just admin as ji said
// make sure readyState check is there or it crashes
function broadcastNotification(notification) {
  const message = JSON.stringify(notification);
  clients.forEach((client) => {
    if (client.readyState === 1) {
      client.send(message);
    }
  });
}

const mqttClient = new MQTTClient(broadcastNotification);
mqttClient.connect();

const PORT = process.env.PORT || 3000;

server.listen(PORT, () => {
  console.log(`server up on ${PORT}`);
  console.log(`ws ready`);
});

process.on('SIGTERM', () => {
  console.log('sigterm recieved shutting down');
  mqttClient.disconnect();
  server.close(() => {
    console.log('server down');
    process.exit(0);
  });
});
