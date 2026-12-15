import { DomainError, NotFoundError } from '../../../domain/errors.js';

const PROCEDURE = /^sp_[a-z0-9_]+$/;
const FUNCTION = /^fn_[a-z0-9_]+$/;
const NOT_FOUND = Object.freeze({ ORDER_NOT_FOUND: 'el pedido', RETURN_NOT_FOUND: 'la devolución', CUSTOMER_NOT_FOUND: 'el cliente', CONVERSATION_NOT_FOUND: 'la conversación' });
const SIGNAL_MESSAGES = Object.freeze({
  INSUFFICIENT_STOCK: 'No hay stock suficiente para algunos productos',
  INVALID_ITEMS: 'Los productos del pedido no son válidos',
  MISSING_CUSTOMER_DETAILS: 'Se requieren el nombre completo, el celular y la dirección de entrega',
  INVALID_STATE: 'El estado de la conversación no es válido',
  PRICE_CHANGED: 'Los precios cambiaron desde el resumen. Vuelve a armar el pedido y confirma el nuevo total',
  ORDER_NOT_FOUND: 'No se encontró el pedido',
  ORDER_NOT_CANCELLABLE: 'El pedido ya no se puede cancelar desde el chat',
  ORDER_NOT_CONFIRMED: 'Solo se puede entregar un pedido con el pago confirmado',
  ORDER_NOT_IN_REVIEW: 'El pedido no tiene una captura de pago pendiente de revisión',
  NO_PENDING_ORDER: 'No hay un pedido pendiente de pago',
  PROOF_ALREADY_USED: 'Esa captura ya fue registrada en otro pedido',
  ORDER_NOT_DELIVERED: 'Solo se pueden devolver productos de un pedido entregado',
  RETURN_WINDOW_EXPIRED: 'El plazo para devolver ese pedido ya venció',
  RETURN_ALREADY_OPEN: 'Ya hay una devolución en revisión para ese pedido',
  INVALID_RETURN_ITEMS: 'Los productos o cantidades a devolver no coinciden con el pedido',
  RETURN_NOT_FOUND: 'No se encontró la devolución',
  RETURN_ALREADY_RESOLVED: 'La devolución ya fue resuelta'
});

export class SignalError extends Error {
  constructor(code, cause) {
    super(code, { cause });
    this.code = code;
  }
}

function placeholders(params) {
  return params.map(() => '?').join(', ');
}

function translate(error) {
  if (error?.sqlState === '45000') {
    const code = error.sqlMessage;
    if (NOT_FOUND[code]) return new NotFoundError(NOT_FOUND[code]);
    return new DomainError(code, SIGNAL_MESSAGES[code] ?? 'La base de datos rechazó la operación', undefined, { cause: error });
  }
  return error;
}

export class MysqlRoutines {
  constructor(pool) {
    this.pool = pool;
  }

  async call(procedure, params = [], executor = this.pool) {
    if (!PROCEDURE.test(procedure)) throw new TypeError(`Nombre de procedimiento inválido: ${procedure}`);
    try {
      const [results] = await executor.query(`CALL ${procedure}(${placeholders(params)})`, params);
      return Array.isArray(results) ? results.filter(Array.isArray) : [];
    } catch (error) {
      throw translate(error);
    }
  }

  async callOne(procedure, params = [], executor = this.pool) {
    const [rows = []] = await this.call(procedure, params, executor);
    return rows;
  }

  async fn(functions, executor = this.pool) {
    const entries = Object.entries(functions);
    for (const [, { name }] of entries) {
      if (!FUNCTION.test(name)) throw new TypeError(`Nombre de función inválido: ${name}`);
    }
    const select = entries.map(([alias, { name, params = [] }]) => `${name}(${placeholders(params)}) AS \`${alias}\``).join(', ');
    try {
      const [[row]] = await executor.query(`SELECT ${select}`, entries.flatMap(([, { params = [] }]) => params));
      return row;
    } catch (error) {
      throw translate(error);
    }
  }

  async withConnection(work, pool = this.pool) {
    const connection = await pool.getConnection();
    try {
      return await work(connection);
    } finally {
      connection.release();
    }
  }
}

export function toJson(value) {
  return value == null ? null : JSON.stringify(value);
}

export function fromJson(value) {
  if (value == null) return null;
  return typeof value === 'string' ? JSON.parse(value) : value;
}

export function toLocalString(date) {
  return date.toISOString().slice(0, 19).replace('T', ' ');
}
