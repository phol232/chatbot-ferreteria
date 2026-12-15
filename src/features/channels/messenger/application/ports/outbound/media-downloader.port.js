import { definePort } from '../../../../../../shared/application/ports/define-port.js';

export const MediaDownloaderPort = definePort('MediaDownloaderPort', ['downloadBase64']);
