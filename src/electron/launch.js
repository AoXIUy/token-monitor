'use strict';

const { app } = require('electron');
const { startWithLinuxDisplayServer } = require('./linuxDisplayServer');

// Select Ozone (native Wayland by default on Wayland sessions, or XWayland
// when configured) and configure Wayland IME before loading main, taking the
// instance lock, or creating windows.
startWithLinuxDisplayServer({ app, start: () => require('./main') });
