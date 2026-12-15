export const GREETING = 'Hola, ¿en qué puedo ayudarte hoy?';

export const NO_INFORMATION = 'Por ahora no cuento con la información que solicitas, pero la consultaré y te responderé en cuanto disponga de los datos necesarios.';

export const NO_STOCK = 'no se tiene stock disponible en este momento';

export const TECHNICAL_ISSUE = 'Disculpa, tuve un inconveniente técnico y no pude procesar tu mensaje. ¿Podrías intentarlo nuevamente en unos minutos?';

export const NOT_A_PHOTO = 'Recibí un archivo, pero la captura de pago debe ser una foto o una captura de pantalla en formato JPG, PNG o WEBP. No se aceptan PDF ni otros formatos. ¿Puedes enviarla como imagen?';
export const UNSUPPORTED_MESSAGE = 'Por ahora solo puedo leer mensajes de texto. ¿Me cuentas por escrito en qué puedo ayudarte?';

export const WELCOME_BACK = '¡Hola de nuevo! ¿En qué puedo ayudarte hoy?';

export function startsWithGreeting(text) {
  return text.trim().startsWith(GREETING);
}

export function containsNoInformation(text) {
  const normalize = (value) => value.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/\s+/g, ' ');
  return normalize(text).includes(normalize('Por ahora no cuento con la información que solicitas'));
}
