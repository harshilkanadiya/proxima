const express = require('express');
const { WebSocketServer } = require('ws');
const cors = require('cors'); 
const addon = require('bindings')('proxima');

const app = express();
const port = 3000;


app.use(cors()); 
app.use(express.json()); 

//initialize the C++ Engine
const engine = new addon.Orderbook();
let nextOrderId = 1;
console.log("✅ C++ Trading Engine Loaded Successfully!");

//HTTP SERVER
app.get('/', (req, res) => {
  res.send('Proxima Trading Engine is Running!');
});

//WEBSOCKET SERVER (Real-time updates)
const server = app.listen(port, () => {
  console.log(`HTTP Server listening on port ${port}`);
});

const wss = new WebSocketServer({ server });

//Helper: Broadcast the current book to all connected clients
function broadcastOrderbook() {
    const bookState = engine.getOrderInfos();
    const data = JSON.stringify(bookState);
    
    wss.clients.forEach((client) => {
        if (client.readyState === 1) { // 1 = OPEN
            client.send(data);
        }
    });
}

wss.on('connection', (ws) => {
    console.log('Frontend connected via WebSocket');
    // Send initial state immediately upon connection
    ws.send(JSON.stringify(engine.getOrderInfos()));
});

app.post('/order', (req, res) => {
    const { type, side, price, quantity } = req.body;

    const isInt = (v) => Number.isInteger(v);
    if (!isInt(type) || type < 0 || type > 4 ||
        (side !== 0 && side !== 1) ||
        !isInt(quantity) || quantity <= 0 ||
        !isInt(price) || (type !== 3 && price <= 0)) {
        return res.status(400).json({ error: "Invalid order: need integer type 0-4, side 0/1, quantity > 0, and price > 0 for non-market orders" });
    }

    // Monotonic IDs: random IDs could collide, and the engine silently drops duplicates
    const orderId = nextOrderId++;

    console.log(`📩 Received Order: ${side === 0 ? "BUY" : "SELL"} ${quantity} @ ${price}`);

    try {
        const trades = engine.addOrder(type, side, price, quantity, orderId);
        
        broadcastOrderbook();

        res.json({ success: true, orderId, trades });
    } catch (error) {
        console.error("Order Error:", error);
        res.status(500).json({ error: "Failed to place order" });
    }
});