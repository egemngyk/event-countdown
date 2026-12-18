'use strict';

const Desklet  = imports.ui.desklet;
const Settings = imports.ui.settings;
const St       = imports.gi.St;
const Clutter  = imports.gi.Clutter;
const Mainloop = imports.mainloop;

/* ------------------------------------------------------------------ */
/* Settings keys                                                      */
/* ------------------------------------------------------------------ */

const CFG_KEYS = [
    'eventName',
    'eventDay', 'eventMonth', 'eventYear',
    'eventIncludeHour', 'eventHour', 'eventMinute',
    'displayMode', 'useDecimals',
    'language', 'compact',
    'width', 'height', 'dragResize', 'fontSize', 'uiScale',
    'bgColor', 'cardBgColor', 'cardColorMode', 'textColor', 'cardTextColor', 'accentColor', 'borderColor',
    'opacity', 'deskletFrame', 'borderWidth', 'borderRadius',
    'deskletTitle',
];

const MODES = ['breakdown', 'years', 'months', 'weeks', 'days', 'hours'];

/* ------------------------------------------------------------------ */
/* Translations                                                       */
/* ------------------------------------------------------------------ */

const I18N = {
    tr: {
        years: 'YIL',
        months: 'AY',
        weeks: 'HAFTA',
        days: 'GÜN',
        hours: 'SAAT',
        minutes: 'DAKİKA',
        yearsLeft: 'YIL KALDI',
        monthsLeft: 'AY KALDI',
        weeksLeft: 'HAFTA KALDI',
        daysLeft: 'GÜN KALDI',
        hoursLeft: 'SAAT KALDI',
        arrived: 'Zamanı Geldi!',
        passed: 'Süre Doldu',
        today: 'BUGÜN!',
        targetPrefix: 'Hedef: ',
        totalDaysLabel: function (d) { return 'Toplam ' + d + ' gün'; },
        totalDaysApprox: function (d) { return 'Toplam ~' + d + ' gün'; },
        monthsShort: ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara']
    },
    en: {
        years: 'YEARS',
        months: 'MONTHS',
        weeks: 'WEEKS',
        days: 'DAYS',
        hours: 'HOURS',
        minutes: 'MINS',
        yearsLeft: 'YEARS LEFT',
        monthsLeft: 'MONTHS LEFT',
        weeksLeft: 'WEEKS LEFT',
        daysLeft: 'DAYS LEFT',
        hoursLeft: 'HOURS LEFT',
        arrived: 'Event Arrived!',
        passed: 'Time Passed',
        today: 'TODAY!',
        targetPrefix: 'Target: ',
        totalDaysLabel: function (d) { return 'Total ' + d + ' days'; },
        totalDaysApprox: function (d) { return 'Total ~' + d + ' days'; },
        monthsShort: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
    }
};

/* ------------------------------------------------------------------ */
/* Color helpers                                                      */
/* ------------------------------------------------------------------ */

function parseColor(c) {
    let m = /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+))?\s*\)/.exec(c || '');
    if (m) return [+m[1], +m[2], +m[3], m[4] !== undefined ? +m[4] : 1];
    m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(c || '');
    if (m) return [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16), 1];
    return [128, 128, 128, 1];
}
function rgba(c, a) {
    const p = parseColor(c);
    return 'rgba(' + p[0] + ',' + p[1] + ',' + p[2] + ',' + (a === undefined ? p[3] : a) + ')';
}
/* Composite a translucent foreground color over an opaque background. */
function flatten(fg, bg) {
    const f = parseColor(fg), b = parseColor(bg), a = Math.max(0, Math.min(1, f[3]));
    return 'rgb(' + Math.round(f[0] * a + b[0] * (1 - a)) + ',' +
        Math.round(f[1] * a + b[1] * (1 - a)) + ',' +
        Math.round(f[2] * a + b[2] * (1 - a)) + ')';
}
function lum(p) {
    const f = function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(p[0]) + 0.7152 * f(p[1]) + 0.0722 * f(p[2]);
}
/* Falls back to black/white when the chosen color is unreadable on the background. */
function readable(fg, bg) {
    const a = lum(parseColor(fg)), b = lum(parseColor(bg));
    const r = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    if (r >= 3.2) return fg;
    return b > 0.4 ? 'rgb(20,20,24)' : 'rgb(245,245,250)';
}
function rgbToHsl(p) {
    const r = p[0] / 255, g = p[1] / 255, b = p[2] / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h = 0, s = 0;
    const l = (max + min) / 2;
    if (max !== min) {
        const d = max - min;
        s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
        if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
        else if (max === g) h = (b - r) / d + 2;
        else h = (r - g) / d + 4;
        h /= 6;
    }
    return [h, s, l];
}
function hue2rgb(p, q, t) {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
}
function hslToRgb(h, s, l) {
    if (s === 0) { const v = Math.round(l * 255); return [v, v, v]; }
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    return [Math.round(hue2rgb(p, q, h + 1 / 3) * 255),
        Math.round(hue2rgb(p, q, h) * 255),
        Math.round(hue2rgb(p, q, h - 1 / 3) * 255)];
}
/* Light or dark shade of the same color (hue preserved). */
function shadeColor(color, light) {
    const hsl = rgbToHsl(parseColor(color));
    const l = light ? Math.max(hsl[2], 0.72) : Math.min(hsl[2], 0.30);
    const c = hslToRgb(hsl[0], hsl[1], l);
    return 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')';
}
function contrastRatio(a, b) {
    const la = lum(parseColor(a)), lb = lum(parseColor(b));
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
/* auto: keep the color if it already contrasts, otherwise pick the closer light/dark shade. */
function contrastColor(base, mode, bg) {
    if (mode === 'light') return shadeColor(base, true);
    if (mode === 'dark') return shadeColor(base, false);
    if (contrastRatio(base, bg) >= 3.2) return base;
    const light = shadeColor(base, true), dark = shadeColor(base, false);
    return contrastRatio(light, bg) >= contrastRatio(dark, bg) ? light : dark;
}

/* ------------------------------------------------------------------ */
/* Time & Countdown Calculations                                      */
/* ------------------------------------------------------------------ */

function getTargetDate(y, m, d, incHour, h, min) {
    const yr  = parseInt(y, 10) || (new Date().getFullYear() + 1);
    const mo  = Math.min(12, Math.max(1, parseInt(m, 10) || 1));
    const day = Math.min(31, Math.max(1, parseInt(d, 10) || 1));
    const hr  = incHour ? Math.min(23, Math.max(0, parseInt(h, 10) || 0)) : 0;
    const mn  = incHour ? Math.min(59, Math.max(0, parseInt(min, 10) || 0)) : 0;
    return new Date(yr, mo - 1, day, hr, mn, 0, 0);
}

function addCalendarMonths(date, months) {
    const d = new Date(date.getTime());
    const expectedMonth = ((d.getMonth() + months) % 12 + 12) % 12;
    d.setMonth(d.getMonth() + months);
    if (d.getMonth() !== expectedMonth) {
        d.setDate(0);
    }
    return d;
}

function addCalendarYears(date, years) {
    return addCalendarMonths(date, years * 12);
}

function calculateCountdown(now, target) {
    const diffMs = target.getTime() - now.getTime();
    if (diffMs <= 0) {
        return {
            isPassed: true,
            diffMs: diffMs,
            totalDays: 0,
            years: 0,
            months: 0,
            weeks: 0,
            days: 0,
            hours: 0,
            minutes: 0
        };
    }

    let cur = new Date(now.getTime());
    let years = 0;
    while (true) {
        let next = addCalendarYears(cur, 1);
        if (next <= target) {
            years++;
            cur = next;
        } else {
            break;
        }
    }

    let months = 0;
    while (true) {
        let next = addCalendarMonths(cur, 1);
        if (next <= target) {
            months++;
            cur = next;
        } else {
            break;
        }
    }

    const remMs = target.getTime() - cur.getTime();
    const remDays = Math.floor(remMs / (1000 * 60 * 60 * 24));
    const weeks = Math.floor(remDays / 7);
    const days = remDays % 7;

    const msAfterDays = remMs - (remDays * 1000 * 60 * 60 * 24);
    const hours = Math.floor(msAfterDays / (1000 * 60 * 60));
    const minutes = Math.floor((msAfterDays % (1000 * 60 * 60)) / (1000 * 60));
    const totalDays = diffMs / (1000 * 60 * 60 * 24);

    return {
        isPassed: false,
        diffMs: diffMs,
        totalDays: totalDays,
        years: years,
        months: months,
        weeks: weeks,
        days: days,
        hours: hours,
        minutes: minutes
    };
}

/* ------------------------------------------------------------------ */
/* Main Desklet                                                        */
/* ------------------------------------------------------------------ */

function MyDesklet(metadata, desklet_id) {
    this._init(metadata, desklet_id);
}

MyDesklet.prototype = {
    __proto__: Desklet.Desklet.prototype,

    _init: function (metadata, desklet_id) {
        Desklet.Desklet.prototype._init.call(this, metadata, desklet_id);
        this.instanceId  = desklet_id;
        this._cfgIdle    = null;
        this._renderIdle = null;
        this._timer      = null;
        this._rs         = null;
        this._rsId       = null;
        this._rsTimer    = null;
        this._rsGrab     = false;

        try {
            this._setup(metadata, desklet_id);
        } catch (e) {
            global.logError('[event-countdown] startup error: ' + e + '\n' + (e && e.stack ? e.stack : ''));
            try {
                this.setContent(new St.Label({
                    text: 'Desklet failed to start:\n' + e,
                    style: 'color:#ff7b72; padding:8px; background-color:rgba(0,0,0,0.6);'
                }));
            } catch (e2) { /* ignore */ }
        }
    },

    _setup: function (metadata, desklet_id) {
        this.instance_id = desklet_id;
        this.instanceId  = desklet_id;
        this.settings = new Settings.DeskletSettings(this, metadata.uuid, desklet_id);
        this._ensureSettingsRegistered(metadata.uuid, desklet_id);

        // Re-ensure settings registration after any previous instance's destroy animation finishes
        this._regTimer = Mainloop.timeout_add(450, function () {
            this._regTimer = null;
            this._ensureSettingsRegistered(metadata.uuid, desklet_id);
            return false;
        }.bind(this));

        CFG_KEYS.forEach(function (k) {
            this.settings.bindProperty(Settings.BindingDirection.IN, k, 'cfg_' + k, this._onCfgChanged.bind(this));
        }, this);

        this._buildUi();
        this._applyTheme();
        this._render();

        // Periodic timer to keep countdown fresh
        this._timer = Mainloop.timeout_add_seconds(30, function () {
            this._render();
            return true;
        }.bind(this));
    },

    _ensureSettingsRegistered: function (uuid, desklet_id) {
        try {
            const Main = imports.ui.main;
            if (Main && Main.settingsManager && this.settings) {
                Main.settingsManager.register(uuid, desklet_id, this.settings);
                Main.settingsManager.register(uuid, String(desklet_id), this.settings);
                Main.settingsManager.register(uuid, uuid, this.settings);
            }
        } catch (e) { /* ignore */ }
    },

    _buildUi: function () {
        this._root = new St.BoxLayout({ vertical: true, style_class: 'event-root' });

        // middle section: content area + right-edge resize handle
        const mid = new St.BoxLayout({ x_expand: true, y_expand: true });
        this._body = new St.BoxLayout({ vertical: true, x_expand: true, y_expand: true });
        mid.add_actor(this._body);
        mid.add_actor(this._makeHandle('r'));
        this._root.add_actor(mid);

        // bottom section: bottom-edge handle + bottom-right corner handle
        const bottom = new St.BoxLayout({ x_expand: true });
        const hb = this._makeHandle('b');
        hb.x_expand = true;
        bottom.add_actor(hb);
        bottom.add_actor(this._makeHandle('c'));
        this._root.add_actor(bottom);

        this.setContent(this._root);
    },

    _t: function () {
        const lang = (this.cfg_language === 'en') ? 'en' : 'tr';
        return I18N[lang];
    },

    /* UI scale (%): scales fixed pixel values. */
    _px: function (n) {
        const k = Math.max(0.5, Math.min(3, (+this.cfg_uiScale || 100) / 100));
        return Math.max(1, Math.round(n * k));
    },

    /* ---------------- drag-to-resize ---------------- */

    /* kind: 'r' right edge (width), 'b' bottom edge (height), 'c' bottom-right corner (both) */
    _makeHandle: function (kind) {
        const glyph = kind === 'r' ? '⋮' : (kind === 'b' ? '⋯' : '◢');
        const h = new St.Bin({ reactive: true, track_hover: true, can_focus: false });
        const lbl = new St.Label({ text: glyph, x_align: Clutter.ActorAlign.CENTER, y_align: Clutter.ActorAlign.CENTER });
        const self = this;
        const paint = function (on) {
            const enabled = self.cfg_dragResize !== false;
            if (enabled) h.show(); else h.hide();
            h.reactive = enabled;
            const q = self._px.bind(self);
            /* Match the handle to the desklet background so it stays visible on light and dark themes. */
            const ink = readable('rgb(245,245,250)', self.cfg_bgColor || 'rgb(28,30,36)');
            const size = kind === 'r' ? 'width:' + q(10) + 'px; margin-left:' + q(2) + 'px;' :
                kind === 'b' ? 'height:' + q(10) + 'px; margin-top:' + q(2) + 'px;' :
                    'width:' + q(16) + 'px; height:' + q(10) + 'px; margin-top:' + q(2) + 'px;';
            h.style = size + ' border-radius:3px; background-color:' + rgba(ink, on ? 0.28 : (kind === 'c' ? 0.18 : 0.10)) + ';';
            lbl.style = 'font-size:' + q(8) + 'px; padding:0; color:' + rgba(ink, on ? 1 : 0.85) + ';';
        };
        (this._handleList = this._handleList || []).push(paint);
        paint(false);
        h.set_child(lbl);
        h.connect('notify::hover', function () { if (!this._rs) paint(this.cfg_dragResize !== false && h.hover); }.bind(this));
        h.connect('button-press-event', function (actor, event) {
            if (this.cfg_dragResize === false || event.get_button() !== 1) return false;
            this._startResize(kind, event);
            return true; // consume the event so the desklet itself isn't dragged
        }.bind(this));
        return h;
    },

    _startResize: function (kind, event) {
        if (this.cfg_dragResize === false || this._rs) return;
        const c = event.get_coords();
        this._rs = { kind: kind, x: c[0], y: c[1], w: this.cfg_width, h: this.cfg_height };
        // So no events are missed when the pointer leaves the desklet (e.g. over other windows):
        //  1) grab the pointer, 2) listen for button release on the stage,
        //  3) read the real position/button state from global.get_pointer() on a timer.
        try { Clutter.grab_pointer(this._root); this._rsGrab = true; } catch (e) { this._rsGrab = false; }
        this._rsId = global.stage.connect('captured-event', this._onResizeEvent.bind(this));
        this._rsTimer = Mainloop.timeout_add(30, this._resizeTick.bind(this));
    },

    _applyResizePointer: function (px, py) {
        const rs = this._rs;
        if (rs.kind === 'r' || rs.kind === 'c')
            this.cfg_width = Math.max(200, Math.min(2400, Math.round(rs.w + px - rs.x)));
        if (rs.kind === 'b' || rs.kind === 'c')
            this.cfg_height = Math.max(100, Math.min(1600, Math.round(rs.h + py - rs.y)));
        this._applyTheme();
    },

    _resizeTick: function () {
        if (!this._rs) { this._rsTimer = null; return false; }
        try {
            const p = global.get_pointer(); // [x, y, modifiers]
            if (!(p[2] & Clutter.ModifierType.BUTTON1_MASK)) { this._rsTimer = null; this._endResize(true); return false; }
            this._applyResizePointer(p[0], p[1]);
        } catch (e) { /* ignore */ }
        return true;
    },

    _onResizeEvent: function (actor, event) {
        if (!this._rs) return false;
        const type = event.type();
        if (type === Clutter.EventType.MOTION) {
            const c = event.get_coords();
            this._applyResizePointer(c[0], c[1]);
            return true;
        }
        if (type === Clutter.EventType.BUTTON_RELEASE) {
            this._endResize(true);
            return true;
        }
        return false;
    },

    _endResize: function (save) {
        if (this._rsTimer) { Mainloop.source_remove(this._rsTimer); this._rsTimer = null; }
        if (this._rsId) { try { global.stage.disconnect(this._rsId); } catch (e) { /* ignore */ } this._rsId = null; }
        if (this._rsGrab) { try { Clutter.ungrab_pointer(); } catch (e) { /* ignore */ } this._rsGrab = false; }
        const was = !!this._rs;
        this._rs = null;
        if (was) {
            if (save) {
                try {
                    this.settings.setValue('width', this.cfg_width);
                    this.settings.setValue('height', this.cfg_height);
                } catch (e) { global.logError('[event-countdown] could not save size: ' + e); }
            }
            this._onCfgChanged();
        }
    },

    _applyTheme: function () {
        if (this.cfg_dragResize === false && this._rs) this._endResize(false);
        const compact = !!this.cfg_compact;
        const w  = Math.max(160, +(this.cfg_width)        || (compact ? 280 : 360));
        const h  = Math.max(90,  +(this.cfg_height)       || (compact ? 130 : 180));
        const fs = Math.max(8,   +(this.cfg_fontSize)     || 13);
        const op = Math.min(1, Math.max(0, (+(this.cfg_opacity) || 92) / 100));
        const bw = Math.max(0,   +(this.cfg_borderWidth)  || 1);
        const br = Math.max(0,   +(this.cfg_borderRadius) || 14);
        const bg = this.cfg_bgColor     || 'rgb(28,30,36)';
        const fg = this.cfg_textColor   || 'rgb(236,238,242)';
        const bc = this.cfg_borderColor || 'rgba(255,255,255,0.15)';
        const pad = compact ? '8px 12px;' : '12px 16px;';

        /* Cinnamon draws its own themed frame around the desklet content (desklet-with-borders).
         * Clear it inline when the user turns the frame off; restore the theme style when on. */
        if (this.content) {
            this.content.style = this.cfg_deskletFrame === false
                ? 'border:none; border-width:0; background-color:transparent; padding:0; box-shadow:none;'
                : '';
        }

        this._root.style =
            // No fixed/max width: grow with content, cfg_width is only the floor.
            'min-width:'        + w  + 'px;' +
            'min-height:'       + h  + 'px;' +
            'font-size:'        + fs + 'px;' +
            'color:'            + fg + ';' +
            'background-color:' + bg + ';' +
            'border:'           + bw + 'px solid ' + bc + ';' +
            'border-radius:'    + br + 'px;' +
            'opacity:'          + op + ';' +
            'padding:'          + pad;
        (this._handleList || []).forEach(function (h) { h(false); });
    },

    /* ---- render ---- */

    _render: function () {
        this._body.get_children().forEach(function (c) {
            this._body.remove_actor(c);
        }, this);

        const t = this._t();
        const compact = !!this.cfg_compact;
        const fs = Math.max(8, +(this.cfg_fontSize) || 13);
        const accent = this.cfg_accentColor || 'rgb(79,157,222)';
        const deskletBg = this.cfg_bgColor || 'rgb(28,30,36)';
        const rawCardBg = this.cfg_cardBgColor || 'rgba(255,255,255,0.08)';
        const cardColorMode = this.cfg_cardColorMode || 'auto';
        const flatCardBg = flatten(rawCardBg, deskletBg);
        const cardBg = cardColorMode === 'light' ? shadeColor(flatCardBg, true)
            : cardColorMode === 'dark' ? shadeColor(flatCardBg, false)
                : (parseColor(rawCardBg)[3] < 0.98 || contrastRatio(flatCardBg, deskletBg) >= 3.2
                    ? rawCardBg : contrastColor(flatCardBg, 'auto', deskletBg));
        const cardBorder = this.cfg_borderColor || 'rgba(255,255,255,0.12)';
        const titleCol = this.cfg_textColor || 'rgb(236,238,242)';
        const cardTextCol = this.cfg_cardTextColor || 'rgb(236,238,242)';

        const now = new Date();
        const target = getTargetDate(
            this.cfg_eventYear,
            this.cfg_eventMonth,
            this.cfg_eventDay,
            !!this.cfg_eventIncludeHour,
            this.cfg_eventHour,
            this.cfg_eventMinute
        );

        const info = calculateCountdown(now, target);

        // Header Row: Title & Subtitle on left, Mode Button on right
        const headerRow = new St.BoxLayout({
            vertical: false,
            style_class: 'event-header',
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER
        });
        headerRow.style = 'margin-bottom:' + (compact ? '8px;' : '12px;');

        const titleBox = new St.BoxLayout({
            vertical: true,
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER
        });

        const titleText = this.cfg_deskletTitle || this.cfg_eventName || 'Event';
        const titleLbl = new St.Label({
            text: titleText,
            style_class: 'event-title'
        });
        titleLbl.style = 'font-weight:bold; font-size:' + Math.round(fs * 1.15) + 'px; color:' + titleCol + ';';
        titleBox.add_actor(titleLbl);

        // Target Date subtitle
        const monthName = t.monthsShort[target.getMonth()] || (target.getMonth() + 1);
        let dateStr = target.getDate() + ' ' + monthName + ' ' + target.getFullYear();
        if (this.cfg_eventIncludeHour) {
            const padZ = function (n) { return (n < 10 ? '0' : '') + n; };
            dateStr += ' ' + padZ(target.getHours()) + ':' + padZ(target.getMinutes());
        }
        const subLbl = new St.Label({
            text: t.targetPrefix + dateStr,
            style_class: 'event-subtitle'
        });
        subLbl.style = 'font-size:' + Math.round(fs * 0.82) + 'px; opacity:0.75; color:' + titleCol + ';';
        titleBox.add_actor(subLbl);

        headerRow.add_actor(titleBox);

        // Buttons container on header right
        const btnBox = new St.BoxLayout({
            vertical: false,
            style_class: 'event-btn-box',
            y_align: Clutter.ActorAlign.START
        });

        // Small Mode Button ("küçük mod tuşu") — icon only
        const currentMode = this.cfg_displayMode || 'breakdown';

        const modeBtn = new St.Button({
            label: '⇋',
            reactive: true,
            can_focus: true,
            style_class: 'event-mode-btn',
            y_align: Clutter.ActorAlign.START
        });
        modeBtn.style =
            'font-size:' + Math.round(fs * 0.82) + 'px;' +
            'font-weight:600;' +
            'color:' + accent + ';' +
            'background-color:' + cardBg + ';' +
            'border:1px solid ' + cardBorder + ';' +
            'border-radius:6px;' +
            'padding:' + (compact ? '2px 6px;' : '3px 9px;') +
            'margin-left:6px;';

        modeBtn.connect('clicked', this._onModeButtonClicked.bind(this));
        btnBox.add_actor(modeBtn);

        // Small Format Button ("buçuklu mu yoksa küçüğü şeklinde mi")
        const isDecimal = this.cfg_useDecimals !== false;
        const formatBtn = new St.Button({
            label: isDecimal ? '½' : '▾',
            reactive: true,
            can_focus: true,
            style_class: 'event-format-btn',
            y_align: Clutter.ActorAlign.START
        });
        formatBtn.style =
            'font-size:' + Math.round(fs * 0.82) + 'px;' +
            'font-weight:600;' +
            'color:' + (isDecimal ? accent : cardTextCol) + ';' +
            'background-color:' + cardBg + ';' +
            'border:1px solid ' + cardBorder + ';' +
            'border-radius:6px;' +
            'padding:' + (compact ? '2px 6px;' : '3px 9px;') +
            'margin-left:5px;';

        formatBtn.connect('clicked', this._onFormatButtonClicked.bind(this));
        btnBox.add_actor(formatBtn);

        headerRow.add_actor(btnBox);

        this._body.add_actor(headerRow);

        // Body: Content based on displayMode
        if (currentMode === 'breakdown') {
            this._renderBreakdown(info, t, fs, accent, cardBg, cardBorder, cardTextCol, compact);
        } else {
            this._renderSingleUnit(currentMode, info, t, fs, accent, cardBg, cardBorder, cardTextCol, compact);
        }
    },

    /* ---- Breakdown Cards Mode (Only > 0 parameters get cards) ---- */

    _renderBreakdown: function (info, t, fs, accent, cardBg, cardBorder, cardTextCol, compact) {
        const cardsBox = new St.BoxLayout({
            vertical: false,
            style_class: 'event-cards-container',
            x_expand: true,
            y_expand: true,
            x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.CENTER
        });

        const cards = [];
        if (info.years > 0) {
            cards.push({ val: info.years, unit: t.years });
        }
        if (info.months > 0) {
            cards.push({ val: info.months, unit: t.months });
        }
        if (info.weeks > 0) {
            cards.push({ val: info.weeks, unit: t.weeks });
        }
        if (info.days > 0) {
            cards.push({ val: info.days, unit: t.days });
        }

        // If hours are enabled and no year/month card or few cards, and hours > 0
        if (this.cfg_eventIncludeHour && info.hours > 0 && cards.length < 4) {
            cards.push({ val: info.hours, unit: t.hours });
        }

        // If all parameters are 0
        if (cards.length === 0) {
            if (info.isPassed) {
                cards.push({ val: '✔', unit: t.arrived, isStatus: true });
            } else {
                if (this.cfg_eventIncludeHour && info.hours > 0) {
                    cards.push({ val: info.hours, unit: t.hours });
                } else if (this.cfg_eventIncludeHour && info.minutes > 0) {
                    cards.push({ val: info.minutes, unit: t.minutes });
                } else {
                    cards.push({ val: '0', unit: t.today });
                }
            }
        }

        cards.forEach(function (c) {
            const card = new St.BoxLayout({
                vertical: true,
                style_class: 'event-card',
                x_expand: true,
                y_align: Clutter.ActorAlign.CENTER,
                x_align: Clutter.ActorAlign.CENTER
            });

            const pad = compact ? '6px 8px;' : '10px 14px;';
            card.style =
                'background-color:' + cardBg + ';' +
                'border:1px solid ' + cardBorder + ';' +
                'border-radius:10px;' +
                'padding:' + pad +
                'margin:3px;' +
                'min-width:' + (compact ? '48px;' : '62px;');

            const valLbl = new St.Label({
                text: String(c.val),
                style_class: 'event-card-val'
            });
            const valFs = c.isStatus ? Math.round(fs * 1.5) : Math.round(fs * 2.1);
            valLbl.style =
                'font-size:' + valFs + 'px;' +
                'font-weight:bold;' +
                'color:' + accent + ';' +
                'text-align:center;';
            card.add_actor(valLbl);

            const unitLbl = new St.Label({
                text: c.unit,
                style_class: 'event-card-unit'
            });
            unitLbl.style =
                'font-size:' + Math.max(9, Math.round(fs * 0.78)) + 'px;' +
                'font-weight:600;' +
                'opacity:0.85;' +
                'color:' + cardTextCol + ';' +
                'text-align:center;' +
                'margin-top:2px;';
            card.add_actor(unitLbl);

            cardsBox.add_actor(card);
        });

        this._body.add_actor(cardsBox);
    },

    /* ---- Single Unit Mode (Years, Months, Weeks, Days, Hours) ---- */

    _renderSingleUnit: function (mode, info, t, fs, accent, cardBg, cardBorder, cardTextCol, compact) {
        const container = new St.BoxLayout({
            vertical: true,
            style_class: 'event-single-container',
            x_expand: true,
            y_expand: true,
            x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.CENTER
        });

        const heroCard = new St.BoxLayout({
            vertical: true,
            style_class: 'event-card',
            x_expand: true,
            x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.CENTER
        });

        const pad = compact ? '8px 16px;' : '14px 24px;';
        heroCard.style =
            'background-color:' + cardBg + ';' +
            'border:1px solid ' + cardBorder + ';' +
            'border-radius:12px;' +
            'padding:' + pad +
            'margin:4px;' +
            'min-width:' + (compact ? '120px;' : '160px;');

        let mainValStr = '0';
        let unitStr = '';
        let subStr = '';

        const isDecimal = this.cfg_useDecimals !== false;

        if (info.isPassed) {
            mainValStr = '✔';
            unitStr = t.arrived;
        } else if (isDecimal) {
            // Buçuklu / Decimal modu
            if (mode === 'years') {
                const val = info.totalDays / 365.25;
                mainValStr = val >= 10 ? String(Math.round(val)) : val.toFixed(1);
                unitStr = t.yearsLeft;
                subStr = t.totalDaysApprox(Math.floor(info.totalDays));
            } else if (mode === 'months') {
                const val = info.totalDays / 30.4375;
                mainValStr = val >= 10 ? String(Math.round(val)) : val.toFixed(1);
                unitStr = t.monthsLeft;
                subStr = t.totalDaysApprox(Math.floor(info.totalDays));
            } else if (mode === 'weeks') {
                const val = info.totalDays / 7;
                mainValStr = val >= 10 ? String(Math.floor(val)) : val.toFixed(1);
                unitStr = t.weeksLeft;
                subStr = t.totalDaysApprox(Math.floor(info.totalDays));
            } else if (mode === 'days') {
                const val = info.totalDays;
                mainValStr = (val % 1 !== 0 && this.cfg_eventIncludeHour) ? val.toFixed(1) : String(Math.floor(val));
                unitStr = t.daysLeft;
                subStr = (info.totalDays / 7).toFixed(1) + ' ' + t.weeks.toLowerCase();
            } else if (mode === 'hours') {
                const totalHours = Math.floor(info.diffMs / (1000 * 60 * 60));
                mainValStr = String(totalHours);
                unitStr = t.hoursLeft;
                subStr = t.totalDaysApprox(Math.floor(info.totalDays));
            }
        } else {
            // Küçüğü şeklinde modu (Tam birim + bir alt birim, örn: 1 Ay 15 Gün)
            if (mode === 'years') {
                const y = info.years;
                const m = info.months;
                if (y > 0 && m > 0) {
                    mainValStr = y + ' ' + t.years.toLowerCase() + ' ' + m + ' ' + t.months.toLowerCase();
                } else if (y > 0) {
                    mainValStr = y + ' ' + t.years.toLowerCase() + (info.days > 0 ? (' ' + info.days + ' ' + t.days.toLowerCase()) : '');
                } else {
                    mainValStr = m + ' ' + t.months.toLowerCase() + (info.days > 0 ? (' ' + info.days + ' ' + t.days.toLowerCase()) : '');
                }
                unitStr = t.yearsLeft;
                subStr = t.totalDaysLabel(Math.floor(info.totalDays));
            } else if (mode === 'months') {
                // Örneğin 45 gün: 1 Ay 15 Gün (alt bilgi: Toplam 45 gün)
                const totalMonths = (info.years * 12) + info.months;
                const remDays = (info.weeks * 7) + info.days;
                if (totalMonths > 0 && remDays > 0) {
                    mainValStr = totalMonths + ' ' + t.months.toLowerCase() + ' ' + remDays + ' ' + t.days.toLowerCase();
                } else if (totalMonths > 0) {
                    mainValStr = totalMonths + ' ' + t.months.toLowerCase();
                } else {
                    mainValStr = remDays + ' ' + t.days.toLowerCase();
                }
                unitStr = t.monthsLeft;
                subStr = t.totalDaysLabel(Math.floor(info.totalDays));
            } else if (mode === 'weeks') {
                const totalWeeks = Math.floor(info.totalDays / 7);
                const remDays = Math.floor(info.totalDays % 7);
                if (totalWeeks > 0 && remDays > 0) {
                    mainValStr = totalWeeks + ' ' + t.weeks.toLowerCase() + ' ' + remDays + ' ' + t.days.toLowerCase();
                } else if (totalWeeks > 0) {
                    mainValStr = totalWeeks + ' ' + t.weeks.toLowerCase();
                } else {
                    mainValStr = remDays + ' ' + t.days.toLowerCase();
                }
                unitStr = t.weeksLeft;
                subStr = t.totalDaysLabel(Math.floor(info.totalDays));
            } else if (mode === 'days') {
                const d = Math.floor(info.totalDays);
                const h = info.hours;
                if (d > 0 && h > 0) {
                    mainValStr = d + ' ' + t.days.toLowerCase() + ' ' + h + ' ' + t.hours.toLowerCase();
                } else if (d > 0) {
                    mainValStr = d + ' ' + t.days.toLowerCase();
                } else {
                    mainValStr = h + ' ' + t.hours.toLowerCase() + ' ' + info.minutes + ' ' + t.minutes.toLowerCase();
                }
                unitStr = t.daysLeft;
                subStr = t.totalDaysLabel(Math.floor(info.totalDays));
            } else if (mode === 'hours') {
                const totalH = Math.floor(info.diffMs / (1000 * 60 * 60));
                const remM = Math.floor((info.diffMs % (1000 * 60 * 60)) / (1000 * 60));
                mainValStr = totalH + ' ' + t.hours.toLowerCase() + ' ' + remM + ' ' + t.minutes.toLowerCase();
                unitStr = t.hoursLeft;
                subStr = t.totalDaysLabel(Math.floor(info.totalDays));
            }
        }

        const valLen = mainValStr.length;
        let heroFs = Math.round(fs * 2.8);
        if (valLen > 12) {
            heroFs = Math.round(fs * 1.6);
        } else if (valLen > 7) {
            heroFs = Math.round(fs * 2.1);
        }

        const valLbl = new St.Label({
            text: mainValStr,
            style_class: 'event-card-val'
        });
        valLbl.style =
            'font-size:' + heroFs + 'px;' +
            'font-weight:bold;' +
            'color:' + accent + ';' +
            'text-align:center;';
        heroCard.add_actor(valLbl);

        const unitLbl = new St.Label({
            text: unitStr,
            style_class: 'event-card-unit'
        });
        unitLbl.style =
            'font-size:' + Math.round(fs * 0.95) + 'px;' +
            'font-weight:bold;' +
            'opacity:0.9;' +
            'color:' + cardTextCol + ';' +
            'text-align:center;' +
            'margin-top:2px;';
        heroCard.add_actor(unitLbl);

        if (subStr) {
            const subLbl = new St.Label({ text: subStr });
            subLbl.style =
                'font-size:' + Math.round(fs * 0.78) + 'px;' +
                'opacity:0.65;' +
                'color:' + cardTextCol + ';' +
                'text-align:center;' +
                'margin-top:4px;';
            heroCard.add_actor(subLbl);
        }

        container.add_actor(heroCard);
        this._body.add_actor(container);
    },

    /* ---- Mode cycling with "küçük mod tuşu" ---- */

    _onModeButtonClicked: function () {
        const activeModes = this.cfg_eventIncludeHour ? MODES : ['breakdown', 'years', 'months', 'weeks', 'days'];
        const currentMode = this.cfg_displayMode || 'breakdown';
        let idx = activeModes.indexOf(currentMode);
        if (idx === -1) idx = 0;
        const nextMode = activeModes[(idx + 1) % activeModes.length];

        // Persist to desklet settings so it syncs with Cinnamon Settings dialog
        try {
            this.settings.setValue('displayMode', nextMode);
        } catch (e) {
            this.cfg_displayMode = nextMode;
        }

        this._render();
    },

    /* ---- Format toggle ("buçuklu mu yoksa küçüğü şeklinde mi") ---- */

    _onFormatButtonClicked: function () {
        const nextVal = !(this.cfg_useDecimals !== false);

        try {
            this.settings.setValue('useDecimals', nextVal);
        } catch (e) {
            this.cfg_useDecimals = nextVal;
        }

        this._render();
    },

    /* ---- settings change ---- */

    _onCfgChanged: function () {
        if (this._cfgIdle) return;
        this._cfgIdle = Mainloop.idle_add(function () {
            this._cfgIdle = null;
            this._applyTheme();
            this._render();
            return false;
        }.bind(this));
    },

    /* ---- lifecycle ---- */

    on_desklet_removed: function () {
        this._endResize(false);
        if (this._timer)      { Mainloop.source_remove(this._timer);      this._timer      = null; }
        if (this._cfgIdle)    { Mainloop.source_remove(this._cfgIdle);    this._cfgIdle    = null; }
        if (this._renderIdle) { Mainloop.source_remove(this._renderIdle); this._renderIdle = null; }
        if (this._regTimer)   { Mainloop.source_remove(this._regTimer);   this._regTimer   = null; }

        try {
            const DeskletManager = imports.ui.deskletManager;
            const current = DeskletManager.get_object_for_instance(this.instanceId || this.instance_id);
            if (!current || current === this) {
                this.settings.finalize();
            }
        } catch (e) {
            try { this.settings.finalize(); } catch (e2) { /* ignore */ }
        }
    }
};

function main(metadata, desklet_id) {
    return new MyDesklet(metadata, desklet_id);
}
