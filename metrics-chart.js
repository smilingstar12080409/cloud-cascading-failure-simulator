/* ==========================================================================
   YouTube Visual Engineering - Real-Time Telemetry Chart Component
   Archive target: 01_可视化组件库/03_图表与指标监控组件/metrics-chart.js
   ========================================================================== */

window.VisualEng = window.VisualEng || {};

class LiveMetricChart {
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.maxPoints = options.maxPoints || 90;
    this.minVal = options.minVal ?? 0;
    this.maxVal = options.maxVal ?? 100;
    this.autoScale = options.autoScale ?? false;
    this.color = options.color || '#38bdf8';
    this.warnThreshold = options.warnThreshold ?? null;
    this.dangerThreshold = options.dangerThreshold ?? null;
    this.unit = options.unit || '';
    this.data = new Array(this.maxPoints).fill(0);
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

  push(value) {
    this.data.push(value);
    if (this.data.length > this.maxPoints) {
      this.data.shift();
    }
  }

  getDynamicColor(latest) {
    if (this.dangerThreshold !== null && latest >= this.dangerThreshold) return '#ef4444';
    if (this.warnThreshold !== null && latest >= this.warnThreshold) return '#f59e0b';
    return this.color;
  }

  render() {
    const { ctx, width, height, data } = this;
    if (!width || !height) return;

    ctx.clearRect(0, 0, width, height);

    let maxY = this.maxVal;
    if (this.autoScale) {
      const peak = Math.max(...data, this.maxVal);
      maxY = Math.ceil(peak * 1.15);
    }

    // Subtle horizontal grid + crisp Y-axis scale labels
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    for (let i = 1; i <= 3; i++) {
      const y = (height / 4) * i;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    ctx.save();
    ctx.fillStyle = 'rgba(148, 163, 184, 0.65)';
    ctx.font = '600 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(`${Math.round(maxY)}${this.unit}`, 4, 3);
    ctx.textBaseline = 'bottom';
    ctx.fillText(`0${this.unit}`, 4, height - 2);
    ctx.restore();

    // Threshold dashed guide
    if (this.dangerThreshold !== null && this.dangerThreshold < maxY) {
      const ty = height - ((this.dangerThreshold - this.minVal) / (maxY - this.minVal)) * height;
      ctx.save();
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.48)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, ty);
      ctx.lineTo(width, ty);
      ctx.stroke();
      ctx.restore();
    }

    const latest = data[data.length - 1] || 0;
    const strokeColor = this.getDynamicColor(latest);
    const stepX = width / (this.maxPoints - 1);

    // Area fill
    ctx.beginPath();
    for (let i = 0; i < data.length; i++) {
      const x = i * stepX;
      const norm = Math.max(0, Math.min(1, (data[i] - this.minVal) / (maxY - this.minVal)));
      const y = height - norm * (height - 10) - 5;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.lineTo(width, height);
    ctx.lineTo(0, height);
    ctx.closePath();

    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, `${strokeColor}58`);
    grad.addColorStop(1, `${strokeColor}05`);
    ctx.fillStyle = grad;
    ctx.fill();

    // Bold glowing line stroke
    ctx.beginPath();
    for (let i = 0; i < data.length; i++) {
      const x = i * stepX;
      const norm = Math.max(0, Math.min(1, (data[i] - this.minVal) / (maxY - this.minVal)));
      const y = height - norm * (height - 10) - 5;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.save();
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 2.8;
    ctx.shadowColor = strokeColor;
    ctx.shadowBlur = 8;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();
  }
}

window.VisualEng.LiveMetricChart = LiveMetricChart;
