/* ==========================================================================
   A5 Simulation Controller v2: Black Friday E-Commerce Cloud Outage
   10-Node, 4-Tier Architecture with Business Impact Telemetry
   ========================================================================== */

(() => {
  const { TopologyEngine, LiveMetricChart } = window.VisualEng;

  const ZONES = [
    { nx: 0.015, ny: 0.14, nw: 0.345, nh: 0.80, label: '01 · EDGE & INGRESS', tint: 'rgba(14, 165, 233, 0.04)', border: 'rgba(56, 189, 248, 0.18)', labelColor: '#38bdf8' },
    { nx: 0.375, ny: 0.14, nw: 0.225, nh: 0.80, label: '02 · CORE MICROSERVICES', tint: 'rgba(99, 102, 241, 0.04)', border: 'rgba(129, 140, 248, 0.18)', labelColor: '#818cf8' },
    { nx: 0.615, ny: 0.14, nw: 0.175, nh: 0.80, label: '03 · CACHE & ASYNC BUS', tint: 'rgba(34, 197, 94, 0.035)', border: 'rgba(52, 211, 153, 0.18)', labelColor: '#34d399' },
    { nx: 0.805, ny: 0.14, nw: 0.180, nh: 0.80, label: '04 · DATA TIER', tint: 'rgba(245, 158, 11, 0.04)', border: 'rgba(251, 191, 36, 0.18)', labelColor: '#fbbf24' },
  ];

  const SCENES = {
    1: {
      kicker: 'CHAPTER 1 / BLACK FRIDAY BASELINE',
      title: 'E-Commerce Cloud Running Smoothly (120 RPS)',
      narrative: 'Shoppers browse via CDN & Redis (2ms) and check out through Order → Inventory DB (20ms). All 4 tiers are green and revenue flows steadily.',
      params: { baseRps: 120, dbLatency: 20, retryMultiplier: 1, circuitBreaker: false, backoffJitter: false },
    },
    2: {
      kicker: 'CHAPTER 2 / FLASH SALE HOTSPOT',
      title: 'Inventory DB Lock Contention (850ms) — Thread Exhaustion',
      narrative: 'A hot SKU causes row-lock contention in Inventory DB (850ms). DB is NOT down, but Checkout threads pile up to 100% waiting for locks.',
      params: { baseRps: 130, dbLatency: 850, retryMultiplier: 1, circuitBreaker: false, backoffJitter: false },
    },
    3: {
      kicker: 'CHAPTER 3 / CASCADING FAILURE',
      title: 'Retry Storm (3x) — Total E-Commerce Platform Outage',
      narrative: 'Mobile apps & Gateway retry timed-out checkouts 3x! Traffic explodes to 420+ RPS, choking the shared API Gateway and killing Search, Login & Payment too!',
      params: { baseRps: 135, dbLatency: 950, retryMultiplier: 3, circuitBreaker: false, backoffJitter: false },
    },
    4: {
      kicker: 'CHAPTER 4 / CONTAINING BLAST RADIUS',
      title: 'Circuit Breaker OPEN + Backoff Jitter — Storefront Saved!',
      narrative: 'Circuit Breaker trips OPEN, failing Checkout in 1ms. Gateway instantly unclogs — Search, Login, Redis & Payment snap back to 100% green!',
      params: { baseRps: 135, dbLatency: 950, retryMultiplier: 3, circuitBreaker: true, backoffJitter: true },
    },
    5: {
      kicker: 'CHAPTER 5 / GRACEFUL RECOVERY',
      title: 'DB Locks Cleared → Half-Open Probe → Full Recovery',
      narrative: 'Inventory DB recovers to 25ms. Circuit Breaker sends probe requests in HALF-OPEN state, verifies stability, and restores full checkout capacity.',
      params: { baseRps: 130, dbLatency: 25, retryMultiplier: 3, circuitBreaker: true, backoffJitter: true },
    },
  };

  class ECommerceSimulator {
    constructor() {
      this.state = {
        scene: 1,
        paused: false,
        baseRps: 120,
        dbLatency: 20,
        retryMultiplier: 1,
        circuitBreaker: false,
        backoffJitter: false,

        effectiveRps: 120,
        p99Latency: 42,
        errorRate: 0,
        ordersPerSec: 38,
        revLossPerMin: 0,
        cbState: 'DISABLED',
        cbTimer: 0,

        uCdn: 0.22,
        uGateway: 0.25,
        uAuth: 0.18,
        uSearch: 0.24,
        uOrder: 0.26,
        uPayment: 0.19,
        uRedis: 0.16,
        uKafka: 0.20,
        uDb: 0.22,
      };

      this.engine = new TopologyEngine(document.getElementById('topologyCanvas'));
      this.chartRps = new LiveMetricChart(document.getElementById('chartRps'), {
        maxVal: 500, autoScale: true, color: '#38bdf8', warnThreshold: 240, dangerThreshold: 340, unit: '',
      });
      this.chartLatency = new LiveMetricChart(document.getElementById('chartLatency'), {
        maxVal: 1600, autoScale: true, color: '#22c55e', warnThreshold: 320, dangerThreshold: 750, unit: 'ms',
      });
      this.chartError = new LiveMetricChart(document.getElementById('chartError'), {
        maxVal: 100, autoScale: false, color: '#22c55e', warnThreshold: 15, dangerThreshold: 40, unit: '%',
      });

      this.bindUI();
      this.applyScene(1);

      this.lastTime = performance.now();
      this.metricAccumulator = 0;
      this.packetAccumulator = 0;

      window.addEventListener('resize', () => {
        this.engine.resize();
        this.chartRps.resize();
        this.chartLatency.resize();
        this.chartError.resize();
      });

      requestAnimationFrame((t) => this.loop(t));
    }

    bindUI() {
      document.querySelectorAll('.chapter-btn').forEach((btn) => {
        btn.addEventListener('click', () => this.applyScene(Number(btn.dataset.scene)));
      });

      const bindSlider = (id, key, fmt) => {
        const el = document.getElementById(id);
        const valEl = document.getElementById(`${id}Val`);
        el.addEventListener('input', () => {
          this.state[key] = Number(el.value);
          valEl.textContent = fmt(this.state[key]);
        });
      };
      bindSlider('rpsSlider', 'baseRps', (v) => `${v} RPS`);
      bindSlider('dbSlider', 'dbLatency', (v) => `${v} ms`);
      bindSlider('retrySlider', 'retryMultiplier', (v) => `${v}x`);

      document.getElementById('cbToggle').addEventListener('change', (e) => {
        this.state.circuitBreaker = e.target.checked;
        if (!e.target.checked) this.state.cbState = 'DISABLED';
        else this.state.cbState = this.state.dbLatency > 420 ? 'OPEN' : 'CLOSED';
      });

      document.getElementById('jitterToggle').addEventListener('change', (e) => {
        this.state.backoffJitter = e.target.checked;
      });

      document.getElementById('pauseBtn').addEventListener('click', () => this.togglePause());
      document.getElementById('recordBtn').addEventListener('click', () => this.toggleRecordingMode());

      window.addEventListener('keydown', (e) => {
        if (e.key >= '1' && e.key <= '5') this.applyScene(Number(e.key));
        if (e.code === 'Space') {
          e.preventDefault();
          this.togglePause();
        }
        if (e.key.toLowerCase() === 'r') this.toggleRecordingMode();
      });
    }

    togglePause() {
      this.state.paused = !this.state.paused;
      document.getElementById('pauseBtn').textContent = this.state.paused ? '▶ Resume [Space]' : '⏸ Pause [Space]';
    }

    toggleRecordingMode() {
      const shell = document.getElementById('appShell');
      shell.classList.toggle('recording-mode');
      setTimeout(() => {
        this.engine.resize();
        this.chartRps.resize();
        this.chartLatency.resize();
        this.chartError.resize();
      }, 300);
    }

    applyScene(sceneNum) {
      const cfg = SCENES[sceneNum];
      if (!cfg) return;
      this.state.scene = sceneNum;
      Object.assign(this.state, cfg.params);

      if (!this.state.circuitBreaker) {
        this.state.cbState = 'DISABLED';
      } else if (sceneNum === 4) {
        this.state.cbState = 'OPEN';
        this.state.cbTimer = 0;
      } else if (sceneNum === 5) {
        this.state.cbState = 'HALF-OPEN';
        this.state.cbTimer = 0;
      } else {
        this.state.cbState = 'CLOSED';
      }

      document.getElementById('rpsSlider').value = this.state.baseRps;
      document.getElementById('rpsSliderVal').textContent = `${this.state.baseRps} RPS`;
      document.getElementById('dbSlider').value = this.state.dbLatency;
      document.getElementById('dbSliderVal').textContent = `${this.state.dbLatency} ms`;
      document.getElementById('retrySlider').value = this.state.retryMultiplier;
      document.getElementById('retrySliderVal').textContent = `${this.state.retryMultiplier}x`;
      document.getElementById('cbToggle').checked = this.state.circuitBreaker;
      document.getElementById('jitterToggle').checked = this.state.backoffJitter;

      document.getElementById('sceneKicker').textContent = cfg.kicker;
      document.getElementById('sceneTitle').textContent = cfg.title;
      document.getElementById('narrativeBox').textContent = cfg.narrative;

      document.querySelectorAll('.chapter-btn').forEach((btn) => {
        btn.classList.toggle('active', Number(btn.dataset.scene) === sceneNum);
      });
    }

    stepPhysics(dt) {
      const s = this.state;
      const lerp = (a, b, t) => a + (b - a) * Math.min(1, t);

      if (!s.circuitBreaker) {
        s.cbState = 'DISABLED';
      } else {
        s.cbTimer += dt;
        if (s.cbState === 'CLOSED' && s.dbLatency > 450 && s.uOrder > 0.72) {
          s.cbState = 'OPEN';
          s.cbTimer = 0;
        } else if (s.cbState === 'OPEN' && s.dbLatency < 180 && s.cbTimer > 2.2) {
          s.cbState = 'HALF-OPEN';
          s.cbTimer = 0;
        } else if (s.cbState === 'HALF-OPEN' && s.cbTimer > 3.2) {
          s.cbState = s.dbLatency < 180 ? 'CLOSED' : 'OPEN';
          s.cbTimer = 0;
        }
      }

      const dbSlowFactor = Math.min(1, s.dbLatency / 800);
      const cbOpen = s.cbState === 'OPEN';
      const cbHalf = s.cbState === 'HALF-OPEN';

      // Checkout & Order thread saturation
      let targetOrder = (s.baseRps / 300) * 0.42 + (cbOpen ? 0.10 : dbSlowFactor * 0.85);
      if (cbHalf) targetOrder = 0.34;

      // Retry amplification
      let retryAmp = 1;
      if (!cbOpen && targetOrder > 0.65 && s.retryMultiplier > 1) {
        const storm = (targetOrder - 0.6) / 0.4;
        const jitterDamp = s.backoffJitter ? 0.32 : 1.0;
        retryAmp = 1 + (s.retryMultiplier - 1) * storm * 1.18 * jitterDamp;
      } else if (cbOpen && s.retryMultiplier > 1) {
        retryAmp = s.backoffJitter ? 1.10 : 1.42;
      }

      const targetEffectiveRps = s.baseRps * retryAmp;

      // Gateway choke
      let targetGateway = targetEffectiveRps / 380;
      if (!cbOpen && targetOrder > 0.84) {
        targetGateway = Math.min(1.0, targetGateway + 0.40 * (s.retryMultiplier > 1 ? 1.25 : 0.42));
      } else if (cbOpen) {
        targetGateway = Math.min(0.42, (s.baseRps / 320) * 0.62);
      }

      const gwChoke = Math.max(0, (targetGateway - 0.72) / 0.28);

      const targetCdn = Math.min(0.92, 0.18 + (targetEffectiveRps / 500) * 0.55);
      const targetAuth = Math.min(1.0, 0.18 + gwChoke * 0.78);
      const targetSearch = Math.min(1.0, 0.22 + gwChoke * 0.74);
      const targetPayment = Math.min(1.0, 0.17 + gwChoke * 0.80);
      const targetRedis = Math.min(0.45, 0.15 + (s.baseRps / 400) * 0.2); // Redis stays fast!
      const targetKafka = cbOpen ? 0.14 : Math.min(0.55, 0.20 + (1 - gwChoke) * 0.15); // Async bus stays resilient
      const targetDb = cbOpen ? 0.14 : Math.min(1.0, 0.20 + dbSlowFactor * 0.80);

      const rate = dt * 2.5;
      s.uCdn = lerp(s.uCdn, targetCdn, rate);
      s.uGateway = lerp(s.uGateway, Math.min(1, targetGateway), rate);
      s.uAuth = lerp(s.uAuth, targetAuth, rate);
      s.uSearch = lerp(s.uSearch, targetSearch, rate);
      s.uOrder = lerp(s.uOrder, Math.min(1, targetOrder), rate);
      s.uPayment = lerp(s.uPayment, targetPayment, rate);
      s.uRedis = lerp(s.uRedis, targetRedis, rate);
      s.uKafka = lerp(s.uKafka, targetKafka, rate);
      s.uDb = lerp(s.uDb, targetDb, rate);
      s.effectiveRps = lerp(s.effectiveRps, targetEffectiveRps, rate);

      // Latency & Error Rate
      let targetLatency = 38 + s.uGateway * 95;
      if (!cbOpen) {
        targetLatency += dbSlowFactor * 980 + (retryAmp - 1) * 300;
      } else {
        targetLatency = 44 + (s.backoffJitter ? 6 : 22);
      }
      s.p99Latency = lerp(s.p99Latency, targetLatency, rate);

      let targetErr = 0;
      if (cbOpen) {
        targetErr = 22; // Only checkout degraded, browsing/login/payment 100% alive
      } else if (s.uOrder > 0.75) {
        targetErr = 26 + gwChoke * 66;
      }
      s.errorRate = lerp(s.errorRate, Math.min(98, targetErr), rate);

      // Business Impact: Orders/sec & Revenue Loss/min ($85 avg order value)
      const healthyOrders = Math.round(s.baseRps * 0.32);
      const successRatio = Math.max(0.03, 1 - s.errorRate / 100);
      const targetOrders = cbOpen ? 0 : healthyOrders * successRatio;
      s.ordersPerSec = lerp(s.ordersPerSec, targetOrders, rate);
      // Total outage loses browse+cart+checkout (~$55k/min); degraded checkout loses smaller slice
      const targetLoss = s.errorRate < 5 ? 0 : (cbOpen ? 8400 : Math.round((s.errorRate / 100) * 58000));
      s.revLossPerMin = lerp(s.revLossPerMin, targetLoss, rate);

      // Spawn animated packets across 4 tiers
      this.packetAccumulator += dt * Math.min(72, s.effectiveRps * 0.30);
      while (this.packetAccumulator >= 1) {
        this.packetAccumulator -= 1;
        const isStorm = !cbOpen && s.uGateway > 0.78;
        const isRetry = Math.random() < (retryAmp - 1) / retryAmp;

        // Zone 1: Users -> CDN -> Gateway
        this.engine.spawnPacket('users', 'cdn', isStorm ? 'error' : isRetry ? 'retry' : 'normal', 0.025);
        this.engine.spawnPacket('cdn', 'gateway', isStorm ? 'error' : isRetry ? 'retry' : 'normal', 0.024);

        // Zone 2: Gateway -> 4 Core Microservices
        const r = Math.random();
        if (r < 0.22) {
          const t = gwChoke > 0.35 ? 'error' : 'normal';
          this.engine.spawnPacket('gateway', 'auth', t, 0.021);
          if (t === 'normal') this.engine.spawnPacket('auth', 'redis', 'normal', 0.024);
        } else if (r < 0.48) {
          const t = gwChoke > 0.35 ? 'error' : 'normal';
          this.engine.spawnPacket('gateway', 'search', t, 0.021);
          if (t === 'normal') this.engine.spawnPacket('search', 'redis', 'normal', 0.024);
        } else if (r < 0.68) {
          const t = gwChoke > 0.35 ? 'error' : 'normal';
          this.engine.spawnPacket('gateway', 'payment', t, 0.021);
          if (t === 'normal') this.engine.spawnPacket('payment', 'kafka', 'async', 0.017);
        } else {
          // Checkout & Order path -> Inventory DB
          const orderType = cbOpen ? 'fastfail' : (s.uOrder > 0.8 ? (isRetry ? 'retry' : 'error') : 'normal');
          this.engine.spawnPacket('gateway', 'order', orderType, 0.019);
          if (!cbOpen) {
            const dbSpeed = Math.max(0.004, 0.020 - dbSlowFactor * 0.015);
            this.engine.spawnPacket('order', 'db', s.dbLatency > 400 ? 'error' : 'normal', dbSpeed);
            if (s.uOrder < 0.7) this.engine.spawnPacket('order', 'kafka', 'async', 0.016);
          } else if (cbHalf && Math.random() < 0.25) {
            this.engine.spawnPacket('order', 'db', 'retry', 0.014);
          }
        }
      }

      // Telemetry update ~10Hz
      this.metricAccumulator += dt;
      if (this.metricAccumulator >= 0.12) {
        this.metricAccumulator = 0;
        const j = (Math.random() - 0.5) * 4;
        this.chartRps.push(Math.max(0, s.effectiveRps + j));
        this.chartLatency.push(Math.max(12, s.p99Latency + j * 2));
        this.chartError.push(Math.max(0, Math.min(100, s.errorRate + j * 0.35)));
        this.updateDomReadouts();
      }
    }

    updateDomReadouts() {
      const s = this.state;
      const rpsEl = document.getElementById('valRps');
      const latEl = document.getElementById('valLatency');
      const errEl = document.getElementById('valError');

      rpsEl.textContent = `${Math.round(s.effectiveRps)} RPS`;
      rpsEl.style.color = s.effectiveRps > 280 ? '#ef4444' : s.effectiveRps > 200 ? '#f59e0b' : '#38bdf8';

      latEl.textContent = `${Math.round(s.p99Latency)} ms`;
      latEl.style.color = s.p99Latency > 650 ? '#ef4444' : s.p99Latency > 220 ? '#f59e0b' : '#22c55e';

      errEl.textContent = `${s.errorRate.toFixed(1)}%`;
      errEl.style.color = s.errorRate > 40 ? '#ef4444' : s.errorRate > 12 ? '#f59e0b' : '#22c55e';

      // Business Impact Readouts (rounded to $500 to prevent visual flicker)
      const ordEl = document.getElementById('bizOrders');
      const lossEl = document.getElementById('bizLoss');
      const revPill = document.getElementById('revPill');

      ordEl.textContent = `${Math.round(s.ordersPerSec)}/s`;
      ordEl.style.color = s.ordersPerSec < 8 ? '#ef4444' : '#22c55e';

      const smoothLoss = Math.round(s.revLossPerMin / 500) * 500;
      if (smoothLoss >= 500) {
        const lossStr = `-$${smoothLoss.toLocaleString()}/m`;
        lossEl.textContent = `-$${smoothLoss.toLocaleString()}/min`;
        lossEl.style.color = s.cbState === 'OPEN' ? '#f59e0b' : '#ef4444';
        revPill.className = 'revenue-pill losing';
        revPill.textContent = s.cbState === 'OPEN'
          ? `DEGRADED ${lossStr}`
          : `OUTAGE ${lossStr}`;
      } else {
        lossEl.textContent = '$0/min';
        lossEl.style.color = '#22c55e';
        revPill.className = 'revenue-pill';
        revPill.textContent = `REVENUE: HEALTHY`;
      }

      const cbPill = document.getElementById('cbPill');
      const cbText = document.getElementById('cbPillText');
      cbPill.className = 'cb-pill ' + (
        s.cbState === 'OPEN' ? 'open' :
        s.cbState === 'HALF-OPEN' ? 'half-open' : 'closed'
      );
      cbText.textContent = `CB: ${s.cbState}`;
    }

    buildGraphData() {
      const s = this.state;
      const pct = (u) => `${Math.round(u * 100)}%`;

      const gwCritical = s.uGateway > 0.82;
      const orderCritical = s.uOrder > 0.82 && s.cbState !== 'OPEN';
      const dbSlow = s.dbLatency > 450;

      const nodes = [
        // Zone 1: Edge & Ingress
        {
          id: 'users', nx: 0.085, ny: 0.54, icon: 'users',
          label: 'Shoppers',
          subMeta: s.retryMultiplier > 1 ? `APP · RETRY ${s.retryMultiplier}x` : 'WEB & MOBILE',
          util: Math.min(1, s.effectiveRps / 420),
          status: s.effectiveRps > 260 ? 'degraded' : 'healthy',
          metricText: `${Math.round(s.effectiveRps)}/s`,
        },
        {
          id: 'cdn', nx: 0.215, ny: 0.34, icon: 'shield',
          label: 'CDN & WAF',
          subMeta: 'EDGE POP · TLS',
          util: s.uCdn,
          status: s.uCdn > 0.8 ? 'degraded' : 'healthy',
          metricText: pct(s.uCdn),
        },
        {
          id: 'gateway', nx: 0.275, ny: 0.64, icon: 'gateway', wide: true,
          label: 'API Gateway',
          subMeta: 'NGINX / ENVOY LB',
          util: s.uGateway,
          status: gwCritical ? 'critical' : 'healthy',
          metricText: pct(s.uGateway),
          callout: gwCritical
            ? { text: `🔥 RETRY STORM · ${Math.round(s.effectiveRps)} RPS`, color: '#ef4444' }
            : (s.cbState === 'OPEN' ? { text: '✓ GATEWAY UNCLOGGED', color: '#22c55e' } : null),
        },

        // Zone 2: Core Microservices
        {
          id: 'auth', nx: 0.488, ny: 0.29, icon: 'lock',
          label: 'User & Auth',
          subMeta: 'K8S · 4 PODS',
          util: s.uAuth,
          status: s.uAuth > 0.75 ? 'critical' : 'healthy',
          metricText: pct(s.uAuth),
          callout: s.cbState === 'OPEN' ? { text: '✓ BLAST RADIUS CONTAINED', color: '#22c55e' } : null,
        },
        {
          id: 'search', nx: 0.488, ny: 0.47, icon: 'search',
          label: 'Catalog & Search',
          subMeta: 'K8S · 6 PODS',
          util: s.uSearch,
          status: s.uSearch > 0.75 ? 'critical' : 'healthy',
          metricText: pct(s.uSearch),
        },
        {
          id: 'order', nx: 0.488, ny: 0.64, icon: 'cart', wide: true,
          label: 'Checkout & Order',
          subMeta: s.cbState === 'OPEN' ? 'DEGRADED · 1ms' : 'K8S · 8 PODS',
          util: s.uOrder,
          status: s.cbState === 'OPEN' ? 'open' : (orderCritical ? 'critical' : 'healthy'),
          metricText: s.cbState === 'OPEN' ? 'FAST-FAIL' : pct(s.uOrder),
          callout: orderCritical
            ? { text: '⚠ THREAD POOL 100% FULL', color: '#f59e0b' }
            : (s.cbState === 'OPEN' ? { text: '⚡ FAIL FAST (1ms)', color: '#a855f7' } : null),
        },
        {
          id: 'payment', nx: 0.488, ny: 0.83, icon: 'card',
          label: 'Payment Service',
          subMeta: 'STRIPE / BANK',
          util: s.uPayment,
          status: s.uPayment > 0.75 ? 'critical' : 'healthy',
          metricText: pct(s.uPayment),
        },

        // Zone 3: Cache & Async Event Bus
        {
          id: 'redis', nx: 0.702, ny: 0.35, icon: 'bolt',
          label: 'Redis Cluster',
          subMeta: 'CACHE · 2ms HIT',
          util: s.uRedis,
          status: 'healthy',
          metricText: pct(s.uRedis),
        },
        {
          id: 'kafka', nx: 0.702, ny: 0.76, icon: 'queue',
          label: 'Kafka Event Bus',
          subMeta: 'ASYNC DECOUPLED',
          util: s.uKafka,
          status: 'async',
          metricText: pct(s.uKafka),
        },

        // Zone 4: Persistence Data Tier
        {
          id: 'db', nx: 0.895, ny: 0.60, icon: 'db', wide: true, tall: true,
          label: 'Inventory DB',
          subMeta: 'POSTGRES PRIMARY',
          util: s.uDb,
          status: dbSlow ? 'critical' : 'healthy',
          metricText: `${s.dbLatency}ms`,
          callout: dbSlow
            ? { text: `⚠ ROW-LOCK CONTENTION · ${s.dbLatency}ms`, color: '#ef4444' }
            : (s.cbState === 'HALF-OPEN' ? { text: '🔍 HALF-OPEN PROBE', color: '#f59e0b' } : null),
        },
      ];

      const links = [
        { from: 'users', to: 'cdn', congested: gwCritical },
        { from: 'cdn', to: 'gateway', congested: gwCritical },
        { from: 'gateway', to: 'auth', congested: s.uAuth > 0.75 },
        { from: 'gateway', to: 'search', congested: s.uSearch > 0.75 },
        { from: 'gateway', to: 'order', congested: orderCritical },
        { from: 'gateway', to: 'payment', congested: s.uPayment > 0.75 },
        { from: 'auth', to: 'redis', congested: false },
        { from: 'search', to: 'redis', congested: false },
        { from: 'order', to: 'db', congested: dbSlow && s.cbState !== 'OPEN', hasCircuitBreaker: true },
        { from: 'order', to: 'kafka', async: true },
        { from: 'payment', to: 'kafka', async: true },
      ];

      return { nodes, links };
    }

    loop(now) {
      const dt = Math.min(0.05, (now - this.lastTime) / 1000);
      this.lastTime = now;

      if (!this.state.paused) {
        this.stepPhysics(dt);
      }

      const { nodes, links } = this.buildGraphData();
      this.engine.render(ZONES, nodes, links, this.state.cbState, this.state.paused ? 0 : dt);
      this.chartRps.render();
      this.chartLatency.render();
      this.chartError.render();

      requestAnimationFrame((t) => this.loop(t));
    }
  }

  new ECommerceSimulator();
})();
