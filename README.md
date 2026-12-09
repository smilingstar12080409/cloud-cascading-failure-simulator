# ⚡ Black Friday E-Commerce Cloud Cascading Failure Simulator

🌐 **Live Interactive Demo**: https://smilingstar12080409.github.io/cloud-cascading-failure-simulator/  
🎬 **Watch the Video Walkthrough on YouTube**: https://www.youtube.com/watch?v=GS4ffuH3K38

An interactive, zero-dependency 4-tier cloud architecture simulator built to visualize **how a single slow database triggers a retry storm and takes down an entire microservice platform** — and how **Circuit Breakers** and **Exponential Backoff with Jitter** contain the blast radius.

## 🏗 Simulated 4-Tier Architecture
- **01 · Edge & Ingress**: Shoppers (Web & Mobile) → CDN & WAF → API Gateway (Nginx / Envoy LB)
- **02 · Core Microservices**: User & Auth, Catalog & Search, Checkout & Order, Payment Service
- **03 · Cache & Async Bus**: Redis Cluster (2ms cache hits) & Kafka Event Bus (async decoupling)
- **04 · Data Tier**: Inventory Primary DB (PostgreSQL — flash-sale row-lock contention hotspot)

## 🎮 Interactive Story Chapters (Keyboard Shortcuts `1`–`5`)
- **`1` · Healthy Baseline**: Steady 120 RPS, 20ms DB latency, green telemetry across all 4 tiers.
- **`2` · DB Lock Contention**: Inventory DB slows to 850ms (not crashed!) → Checkout thread pool saturates to 100%.
- **`3` · Retry Storm**: 3x automatic retries amplify traffic to 400+ RPS → API Gateway chokes → innocent Auth, Search & Payment services fail too (Cascading Failure + real-time revenue loss counter).
- **`4` · Circuit Breaker + Jitter**: Circuit Breaker trips `OPEN` (1ms fast-fail) → Gateway unclogs instantly → Storefront & Payments recover to 100% green.
- **`5` · Graceful Recovery**: DB heals → `HALF-OPEN` probe verifies stability → full checkout restored.
- **`R`**: Toggle Clean Recording Mode (16:9 full-stage view) · **`Space`**: Pause / Resume.

## 🚀 Run Locally
Zero build step required — simply open `index.html` in any modern browser, or serve locally:
```bash
python -m http.server 8765
```
