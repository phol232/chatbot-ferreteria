import { definePort } from '../define-port.js';

export const LoggerPort = definePort('LoggerPort', ['debug', 'info', 'warn', 'error', 'child']);
