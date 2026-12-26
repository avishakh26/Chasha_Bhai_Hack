/**
 * চাষা ভাই — satellite result helpers (loaded AFTER assets/chasha-v2.js).
 *
 * 1. Chart.js line chart of field greenness vs the neighbour ring
 *    (the official Chart.js library; the existing SVG sparkline stays as fallback).
 * 2. A "Download CSV" button that calls /api/ndvi_export for the last scan.
 *
 * Does not change diagnosis, chat or map wording. Safe to add on a PC copy
 * that already has later Bangla edits: only append two script tags in index.html.
 */
(function () {
  'use strict';
  var lastQuery = null; // body of the last scan: { geometry, days } or { lat, lon, radius_m, days }
  var lastSeries = [];
  var chart = null;

  function loadChartJs(cb) {
    if (window.Chart) { cb(); return; }
    var s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/chart.js@4.4.8/dist/chart.umd.min.js';
    s.async = true;
    s.onload = function () { cb(); };
    s.onerror = function () { /* keep the SVG sparkline */ };
    document.head.appendChild(s);
  }

  function ensureCanvas() {
    var spark = document.getElementById('satSpark');
    if (!spark) return null;
    var canvas = document.getElementById('satChart');
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.id = 'satChart';
      canvas.width = 640;
      canvas.height = 240;
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', 'Field greenness trend');
      // Chart.js (responsive, maintainAspectRatio:false) sizes itself from its parent,
      // so the parent needs a fixed height of its own or the chart grows without end.
      var box = document.createElement('div');
      box.id = 'satChartBox';
      box.style.cssText = 'position:relative;width:100%;max-width:640px;height:240px;display:none;';
      box.appendChild(canvas);
      spark.insertAdjacentElement('afterend', box);
    }
    return canvas;
  }

  function ensureButton() {
    if (document.getElementById('satCsvBtn')) return;
    var spark = document.getElementById('satSpark');
    if (!spark) return;
    var btn = document.createElement('button');
    btn.id = 'satCsvBtn';
    btn.type = 'button';
    btn.textContent = 'সবুজতা ইতিহাস CSV নামান';
    btn.style.cssText = 'margin:8px 0 0;padding:8px 14px;border-radius:10px;border:1px solid var(--line-strong);background:var(--surface);color:var(--ink);min-height:36px;font:inherit;cursor:pointer;';
    btn.hidden = true;
    btn.addEventListener('click', downloadCsv);
    spark.parentNode.insertBefore(btn, spark.nextSibling);
  }

  function downloadCsv() {
    if (!lastQuery) return;
    fetch('api/ndvi_export', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(lastQuery)
    }).then(function (r) {
      if (!r.ok) throw new Error('export failed');
      return r.blob();
    }).then(function (blob) {
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'chasha-bhai-greenness-field.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
    }).catch(function () {
      alert('CSV নামানো যায়নি। স্যাটেলাইট সেবা চালু আছে কি না দেখুন।');
    });
  }

  function renderChart(series) {
    lastSeries = series || [];
    ensureButton();
    var btn = document.getElementById('satCsvBtn');
    if (btn) btn.hidden = lastSeries.length === 0;
    var ok = lastSeries.filter(function (s) { return s && s.usable; }).slice().reverse();
    if (chart) { chart.destroy(); chart = null; }
    var spark = document.getElementById('satSpark');
    if (ok.length < 2 || !window.Chart) {
      // Nothing to plot: drop the previous field's chart and show the SVG message again.
      var old = document.getElementById('satChartBox');
      if (old) old.style.display = 'none';
      if (spark) spark.style.display = '';
      return;
    }
    var canvas = ensureCanvas();
    if (!canvas) return;
    if (spark) spark.style.display = 'none';
    canvas.parentNode.style.display = 'block';
    var cs = getComputedStyle(document.documentElement);
    window.Chart.defaults.color = cs.getPropertyValue('--ink-soft').trim() || '#656b62';
    window.Chart.defaults.borderColor = cs.getPropertyValue('--line').trim() || '#e4e4de';
    var pct = function (v) { return v == null ? null : Math.round(v * 100); }; // the same 0-100 score as the text
    chart = new window.Chart(canvas.getContext('2d'), {
      type: 'line',
      data: {
        labels: ok.map(function (s) { return s.date; }),
        datasets: [
          {
            label: 'জমির সবুজতা',
            data: ok.map(function (s) { return pct(s.ndvi); }),
            borderColor: '#3f9a5c',
            backgroundColor: 'rgba(63,154,92,.15)',
            tension: 0.2,
            pointRadius: 3
          },
          {
            label: 'আশেপাশের জমি',
            data: ok.map(function (s) { return pct(s.neighbour_ndvi); }),
            borderColor: '#c4872a',
            borderDash: [5, 4],
            tension: 0.2,
            pointRadius: 2,
            spanGaps: true
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { labels: { font: { family: 'Hind Siliguri, sans-serif', size: 12 } } },
          tooltip: { mode: 'index', intersect: false }
        },
        scales: {
          y: { min: 0, max: 100, title: { display: true, text: 'সবুজতা (০–১০০)' } }
        }
      }
    });
  }

  var origFetch = window.fetch;
  window.fetch = function (input, init) {
    var url = typeof input === 'string' ? input : (input && input.url) || '';
    var p = origFetch.apply(this, arguments);
    if (url.indexOf('/api/ndvi') === -1 || url.indexOf('ndvi_export') !== -1) return p;
    try {
      if (init && typeof init.body === 'string') lastQuery = JSON.parse(init.body);
    } catch (e) { /* ignore parse errors */ }
    p.then(function (res) {
      if (!res.ok) return;
      res.clone().json().then(function (d) {
        if (d && Array.isArray(d.series)) loadChartJs(function () { renderChart(d.series); });
        else { ensureButton(); var b = document.getElementById('satCsvBtn'); if (b) b.hidden = false; }
      }).catch(function () {});
    }, function () { /* the page handles a failed or cancelled scan */ });
    return p;
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', ensureButton);
  } else {
    ensureButton();
  }
})();
