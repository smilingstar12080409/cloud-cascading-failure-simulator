/* ==========================================================================
   YouTube Visual Engineering - Multi-Tier Enterprise Architecture Engine v2
   Archive target: 01_可视化组件库/02_节点连线与数据流组件/graph-engine.js
   ========================================================================== */

(() => {
  window.VisualEng = window.VisualEng || {};

  class TopologyEngine {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.packets = [];
      this.time = 0;
      this.resize();
    }

    resize() {
      const rect = this.canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      this.canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      this.canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.width = rect.width;
      this.height = rect.height;
    }

    pos(nx, ny) {
      return {
        x: nx * this.width,
        y: ny * this.height,
      };
    }

    spawnPacket(fromId, toId, type = 'normal', speed = 0.016) {
      if (this.packets.length > 340) return;
      this.packets.push({
        fromId,
        toId,
        type, // 'normal' | 'retry' | 'error' | 'fastfail' | 'async'
        t: 0,
        speed: speed * (0.88 + Math.random() * 0.24),
        offset: (Math.random() - 0.5) * 10,
      });
    }

    getNodeColor(util, status) {
      if (status === 'open') return '#a855f7';
      if (status === 'async') return '#38bdf8';
      if (util >= 0.84 || status === 'critical') return '#ef4444';
      if (util >= 0.58 || status === 'degraded') return '#f59e0b';
      return '#22c55e';
    }

    getPacketColor(type) {
      switch (type) {
        case 'retry': return '#f59e0b';
        case 'error': return '#ef4444';
        case 'fastfail': return '#a855f7';
        case 'async': return '#38bdf8';
        default: return '#22c55e';
      }
    }

    // Smooth cubic Bezier connecting right edge of source card to left edge of target card
    getEndpoints(a, b) {
      const startX = a.x + a.w / 2;
      const startY = a.y;
      const endX = b.x - b.w / 2;
      const endY = b.y;
      const dx = Math.max(36, (endX - startX) * 0.48);
      return {
        x0: startX, y0: startY,
        cx1: startX + dx, cy1: startY,
        cx2: endX - dx, cy2: endY,
        x1: endX, y1: endY,
      };
    }

    evalCubic(ep, t, offset = 0) {
      const mt = 1 - t;
      const mt2 = mt * mt;
      const t2 = t * t;
      const x = mt2 * mt * ep.x0 + 3 * mt2 * t * ep.cx1 + 3 * mt * t2 * ep.cx2 + t2 * t * ep.x1;
      const y = mt2 * mt * ep.y0 + 3 * mt2 * t * ep.cy1 + 3 * mt * t2 * ep.cy2 + t2 * t * ep.y1 + offset * Math.sin(t * Math.PI);
      return { x, y };
    }

    drawSwimlanes(zones) {
      const { ctx, width, height } = this;
      for (const z of zones) {
        const x = z.nx * width;
        const y = z.ny * height;
        const w = z.nw * width;
        const h = z.nh * height;

        ctx.save();
        ctx.fillStyle = z.tint || 'rgba(15, 23, 42, 0.34)';
        ctx.strokeStyle = z.border || 'rgba(148, 163, 184, 0.14)';
        ctx.lineWidth = 1;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, 14);
        ctx.fill();
        ctx.stroke();

        // Zone Header Tag
        ctx.setLineDash([]);
        ctx.fillStyle = z.labelColor || '#64748b';
        ctx.font = '700 9.5px "JetBrains Mono", monospace';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(z.label, x + 12, y + 10);
        ctx.restore();
      }
    }

    drawIcon(ctx, icon, x, y, color) {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = 1.6;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      switch (icon) {
        case 'users': // Shopper silhouette
          ctx.beginPath();
          ctx.arc(x, y - 3.5, 3.2, 0, Math.PI * 2);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(x, y + 6, 5.8, Math.PI * 1.15, Math.PI * 1.85);
          ctx.stroke();
          break;
        case 'shield': // CDN / WAF
          ctx.beginPath();
          ctx.moveTo(x, y - 6.5);
          ctx.lineTo(x + 5.5, y - 4);
          ctx.lineTo(x + 4.5, y + 2.5);
          ctx.lineTo(x, y + 6.5);
          ctx.lineTo(x - 4.5, y + 2.5);
          ctx.lineTo(x - 5.5, y - 4);
          ctx.closePath();
          ctx.stroke();
          break;
        case 'gateway': // Router arrows
          ctx.beginPath();
          ctx.roundRect(x - 6, y - 5, 12, 10, 2);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(x - 3, y);
          ctx.lineTo(x + 3, y);
          ctx.moveTo(x + 1, y - 2.5);
          ctx.lineTo(x + 3.5, y);
          ctx.lineTo(x + 1, y + 2.5);
          ctx.stroke();
          break;
        case 'lock': // Auth
          ctx.beginPath();
          ctx.roundRect(x - 5, y - 1, 10, 7, 1.5);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(x, y - 1.5, 3.2, Math.PI, 0);
          ctx.stroke();
          break;
        case 'search': // Catalog/Search
          ctx.beginPath();
          ctx.arc(x - 1.5, y - 1.5, 4.2, 0, Math.PI * 2);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(x + 1.8, y + 1.8);
          ctx.lineTo(x + 5.5, y + 5.5);
          ctx.stroke();
          break;
        case 'cart': // Checkout & Order
          ctx.beginPath();
          ctx.moveTo(x - 6.5, y - 4.5);
          ctx.lineTo(x - 4, y - 4.5);
          ctx.lineTo(x - 2.5, y + 2);
          ctx.lineTo(x + 4.5, y + 2);
          ctx.lineTo(x + 6, y - 2.5);
          ctx.lineTo(x - 3.5, y - 2.5);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(x - 1.5, y + 5, 1.2, 0, Math.PI * 2);
          ctx.arc(x + 3.8, y + 5, 1.2, 0, Math.PI * 2);
          ctx.fill();
          break;
        case 'card': // Payment
          ctx.beginPath();
          ctx.roundRect(x - 6.5, y - 4.5, 13, 9, 1.5);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(x - 6.5, y - 1);
          ctx.lineTo(x + 6.5, y - 1);
          ctx.stroke();
          break;
        case 'bolt': // Redis Cache
          ctx.beginPath();
          ctx.moveTo(x + 1, y - 6.5);
          ctx.lineTo(x - 4.5, y + 0.5);
          ctx.lineTo(x, y + 0.5);
          ctx.lineTo(x - 1, y + 6.5);
          ctx.lineTo(x + 4.5, y - 0.5);
          ctx.lineTo(x, y - 0.5);
          ctx.closePath();
          ctx.stroke();
          break;
        case 'queue': // Kafka Event Bus
          for (let i = -4; i <= 4; i += 4) {
            ctx.beginPath();
            ctx.moveTo(x - 5.5, y + i);
            ctx.lineTo(x + 5.5, y + i);
            ctx.stroke();
          }
          break;
        case 'db': // Postgres Cylinder
          ctx.beginPath();
          ctx.ellipse(x, y - 4, 5.5, 2.2, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(x - 5.5, y - 4);
          ctx.lineTo(x - 5.5, y + 4);
          ctx.ellipse(x, y + 4, 5.5, 2.2, 0, Math.PI, 0, true);
          ctx.lineTo(x + 5.5, y - 4);
          ctx.stroke();
          break;
        default:
          ctx.beginPath();
          ctx.arc(x, y, 4, 0, Math.PI * 2);
          ctx.stroke();
      }
      ctx.restore();
    }

    drawCallout(ctx, x, y, text, color) {
      ctx.save();
      ctx.font = '700 10px "JetBrains Mono", monospace';
      const tw = ctx.measureText(text).width + 18;
      const th = 22;
      const bx = x - tw / 2;
      const by = y - th;

      ctx.shadowColor = color;
      ctx.shadowBlur = 12;
      ctx.fillStyle = 'rgba(7, 11, 20, 0.94)';
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(bx, by, tw, th, 6);
      ctx.fill();
      ctx.stroke();

      ctx.shadowBlur = 0;
      ctx.fillStyle = color;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, x, by + th / 2 + 0.5);
      ctx.restore();
    }

    render(zones, nodes, links, cbState, dt) {
      const { ctx, width, height } = this;
      this.time += dt;
      ctx.clearRect(0, 0, width, height);

      // Subtle architectural dot grid
      ctx.fillStyle = 'rgba(148, 163, 184, 0.08)';
      const grid = 28;
      for (let x = grid; x < width; x += grid) {
        for (let y = grid; y < height; y += grid) {
          ctx.fillRect(x, y, 1.3, 1.3);
        }
      }

      // 1. Draw Swimlane Architecture Zones
      this.drawSwimlanes(zones);

      // Responsive card dimensions
      const baseW = Math.max(122, Math.min(156, width * 0.132));
      const baseH = Math.max(58, Math.min(68, height * 0.125));

      const nodeMap = {};
      for (const n of nodes) {
        const p = this.pos(n.nx, n.ny);
        const w = n.wide ? baseW * 1.12 : baseW;
        const h = n.tall ? baseH * 1.1 : baseH;
        nodeMap[n.id] = { ...n, x: p.x, y: p.y, w, h };
      }

      // 2. Draw Glowing Pipes / Links
      for (const link of links) {
        const a = nodeMap[link.from];
        const b = nodeMap[link.to];
        if (!a || !b) continue;

        const ep = this.getEndpoints(a, b);
        const isCbLink = link.hasCircuitBreaker;
        const isBroken = isCbLink && cbState === 'OPEN';
        const isHalfOpen = isCbLink && cbState === 'HALF-OPEN';

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(ep.x0, ep.y0);
        ctx.bezierCurveTo(ep.cx1, ep.cy1, ep.cx2, ep.cy2, ep.x1, ep.y1);

        if (isBroken) {
          ctx.setLineDash([7, 7]);
          ctx.strokeStyle = 'rgba(168, 85, 247, 0.85)';
          ctx.lineWidth = 2.5;
        } else if (isHalfOpen) {
          ctx.setLineDash([5, 5]);
          ctx.strokeStyle = 'rgba(245, 158, 11, 0.85)';
          ctx.lineWidth = 2.4;
        } else if (link.async) {
          ctx.setLineDash([4, 5]);
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
          ctx.lineWidth = 1.8;
        } else if (link.congested) {
          ctx.strokeStyle = 'rgba(239, 68, 68, 0.65)';
          ctx.lineWidth = 2.8;
          ctx.shadowColor = '#ef4444';
          ctx.shadowBlur = 8;
        } else {
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
          ctx.lineWidth = 1.8;
        }
        ctx.stroke();

        // Small directional arrowhead at target left edge
        ctx.setLineDash([]);
        ctx.fillStyle = isBroken ? '#a855f7' : (link.congested ? '#ef4444' : 'rgba(148, 163, 184, 0.5)');
        ctx.beginPath();
        ctx.moveTo(ep.x1, ep.y1);
        ctx.lineTo(ep.x1 - 7, ep.y1 - 3.8);
        ctx.lineTo(ep.x1 - 7, ep.y1 + 3.8);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        // Circuit Breaker Pill on Checkout -> Inventory DB link
        if (isCbLink && cbState !== 'DISABLED') {
          const mid = this.evalCubic(ep, 0.5, 0);
          const badgeColor =
            cbState === 'OPEN' ? '#a855f7' :
            cbState === 'HALF-OPEN' ? '#f59e0b' : '#22c55e';

          ctx.save();
          ctx.fillStyle = '#070b14';
          ctx.strokeStyle = badgeColor;
          ctx.lineWidth = 1.8;
          ctx.shadowColor = badgeColor;
          ctx.shadowBlur = 10;
          ctx.beginPath();
          ctx.roundRect(mid.x - 45, mid.y - 12, 90, 24, 12);
          ctx.fill();
          ctx.stroke();

          ctx.shadowBlur = 0;
          ctx.fillStyle = badgeColor;
          ctx.font = '700 9.5px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(`⚡ ${cbState}`, mid.x, mid.y + 0.5);
          ctx.restore();
        }
      }

      // 3. Draw Animated Glowing Packets with Soft Comet Trail
      for (let i = this.packets.length - 1; i >= 0; i--) {
        const p = this.packets[i];
        p.t += p.speed * (dt * 60);
        if (p.t >= 1) {
          this.packets.splice(i, 1);
          continue;
        }
        const a = nodeMap[p.fromId];
        const b = nodeMap[p.toId];
        if (!a || !b) continue;

        const ep = this.getEndpoints(a, b);
        const pt = this.evalCubic(ep, p.t, p.offset);
        const tail = this.evalCubic(ep, Math.max(0, p.t - 0.06), p.offset);
        const col = this.getPacketColor(p.type);

        ctx.save();
        // Trail
        const grad = ctx.createLinearGradient(tail.x, tail.y, pt.x, pt.y);
        grad.addColorStop(0, `${col}00`);
        grad.addColorStop(1, col);
        ctx.strokeStyle = grad;
        ctx.lineWidth = p.type === 'retry' ? 3.2 : 2.4;
        ctx.beginPath();
        ctx.moveTo(tail.x, tail.y);
        ctx.lineTo(pt.x, pt.y);
        ctx.stroke();

        // Glowing head
        ctx.shadowColor = col;
        ctx.shadowBlur = 10;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, p.type === 'retry' ? 3.2 : 2.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 4. Draw Enterprise Glassmorphic Service Cards
      for (const n of Object.values(nodeMap)) {
        const color = this.getNodeColor(n.util, n.status);
        const left = n.x - n.w / 2;
        const top = n.y - n.h / 2;
        const isCritical = n.util >= 0.84 || n.status === 'critical';

        // Critical pulsing glow behind card
        if (isCritical) {
          const pulse = 0.16 + 0.1 * Math.sin(this.time * 7);
          ctx.save();
          ctx.fillStyle = `rgba(239, 68, 68, ${pulse})`;
          ctx.beginPath();
          ctx.roundRect(left - 6, top - 6, n.w + 12, n.h + 12, 14);
          ctx.fill();
          ctx.restore();
        }

        // Card surface
        ctx.save();
        const cardGrad = ctx.createLinearGradient(left, top, left, top + n.h);
        cardGrad.addColorStop(0, 'rgba(19, 29, 50, 0.94)');
        cardGrad.addColorStop(1, 'rgba(9, 14, 26, 0.96)');
        ctx.fillStyle = cardGrad;
        ctx.strokeStyle = isCritical ? '#ef4444' : (n.status === 'open' ? '#a855f7' : 'rgba(148, 163, 184, 0.24)');
        ctx.lineWidth = isCritical || n.status === 'open' ? 1.8 : 1.1;
        ctx.beginPath();
        ctx.roundRect(left, top, n.w, n.h, 11);
        ctx.fill();
        ctx.stroke();

        // Top colored accent strip
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.roundRect(left + 10, top, n.w - 20, 2.5, [0, 0, 3, 3]);
        ctx.fill();

        // Icon badge (left side)
        const iconBoxX = left + 20;
        const iconBoxY = top + 23;
        ctx.fillStyle = `${color}1a`;
        ctx.beginPath();
        ctx.roundRect(iconBoxX - 11, iconBoxY - 11, 22, 22, 6);
        ctx.fill();
        this.drawIcon(ctx, n.icon, iconBoxX, iconBoxY, color);

        // Service Title & Sub-meta
        ctx.fillStyle = '#f8fafc';
        ctx.font = '700 11.5px "Inter", sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(n.label, left + 36, top + 11);

        ctx.fillStyle = '#94a3b8';
        ctx.font = '500 9.5px "JetBrains Mono", monospace';
        ctx.fillText(n.subMeta || '', left + 36, top + 26);

        // Utilization progress bar (bottom half of card)
        const barX = left + 10;
        const barY = top + n.h - 16;
        const barW = n.w - 56;
        const barH = 5;

        ctx.fillStyle = 'rgba(148, 163, 184, 0.16)';
        ctx.beginPath();
        ctx.roundRect(barX, barY, barW, barH, 3);
        ctx.fill();

        const fillW = Math.max(4, Math.min(1, n.util) * barW);
        ctx.fillStyle = color;
        ctx.shadowColor = color;
        ctx.shadowBlur = 6;
        ctx.beginPath();
        ctx.roundRect(barX, barY, fillW, barH, 3);
        ctx.fill();
        ctx.shadowBlur = 0;

        // Right-aligned live metric readout
        ctx.fillStyle = color;
        ctx.font = '700 10.5px "JetBrains Mono", monospace';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(n.metricText, left + n.w - 10, barY + barH / 2);
        ctx.restore();

        // Optional floating callout annotation above card
        if (n.callout) {
          this.drawCallout(ctx, n.x, top - 8, n.callout.text, n.callout.color);
        }
      }
    }
  }

  window.VisualEng.TopologyEngine = TopologyEngine;
})();
