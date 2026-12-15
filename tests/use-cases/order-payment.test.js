import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHarness } from '../support/harness.js';
import { llmResponse, toolCall } from '../support/fakes.js';
import { MESSAGE_KINDS } from '../../src/features/conversation/domain/message-kind.js';

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex').toString('base64');
const PDF = Buffer.from('%PDF-1.7\n%comprobante').toString('base64');
const details = { full_name: 'Ana Pérez', phone: '987654321', address: 'Av. Lima 123' };
const prepare = [
  { toolCalls: [toolCall('set_order_items', { items: [{ product_id: 1, quantity: 2 }] }), toolCall('save_customer_details', details)] },
  { text: '¿Confirmas?' }
];
const user = { channel: 'api', externalId: 'pago' };
const send = (app, text) => app.processIncomingMessage.execute({ ...user, text });
const sendImage = (app, imageBase64) => app.processIncomingMessage.execute({ ...user, kind: MESSAGE_KINDS.IMAGE, imageBase64 });

describe('Fallos parciales y pago con captura', () => {
  it('si el modelo falla después de registrar, informa el pedido y no lo duplica', async () => {
    const confirm = { toolCalls: [toolCall('create_order', { confirmed_by_customer: true })] };
    const { app, world } = await createHarness({ steps: [...prepare, confirm, new Error('modelo caído'), confirm, { text: 'ya estaba' }] });
    await send(app, 'quiero 2 cementos');
    const failed = await send(app, 'sí, confirmo');
    assert.match(failed.reply, /Aparté tus productos por S\/ 57\.00.*envía aquí la foto/);
    await send(app, 'sí');
    assert.equal(world.store.orders.length, 1);
    assert.equal(world.store.products.find((product) => product.id === 1).stock, 8);
  });

  it('una foto válida registra el pedido sin revisión de un asesor y muestra el detalle en el chat', async () => {
    const { app, world } = await createHarness({ steps: [...prepare, { toolCalls: [toolCall('create_order', { confirmed_by_customer: true })] }, { text: 'Registrado.' }] });
    assert.match((await sendImage(app, PNG)).reply, /no tienes ningún pedido esperando pago/);
    await send(app, 'quiero 2 cementos');
    await send(app, 'sí, confirmo');
    const [order] = world.store.orders;
    assert.equal(order.status, 'pending_payment');
    assert.match((await sendImage(app, Buffer.from('no soy imagen').toString('base64'))).reply, /JPG, PNG o WEBP/);
    assert.match((await sendImage(app, PDF)).reply, /no se aceptan PDF/);
    assert.equal(order.status, 'pending_payment');
    const registered = await sendImage(app, PNG);
    assert.match(registered.reply, new RegExp(`Tu pedido ${order.code} por S/ 57\\.00 quedó registrado`));
    assert.doesNotMatch(registered.reply, /confirmación|asesor/);
    assert.equal(order.status, 'confirmed');
    assert.match(registered.reply, /• 2 bolsa de Cemento Portland Tipo I \(Bolsa 42\.5 kg\): S\/ 57\.00/);
    assert.match(registered.reply, /Nombre: Ana Pérez\nCelular: 987654321\nDirección de entrega: Av\. Lima 123/);
    assert.doesNotMatch(registered.reply, /correo|whatsapp/i);
    assert.equal(world.store.notifications.length, 0);
    await app.commands.reviewPayment.execute({ code: order.code, approved: false, reason: 'el monto no coincide' });
    assert.equal(order.status, 'pending_payment');
  });

  it('un aviso de Messenger que falla queda pendiente y se reintenta', async () => {
    let attempts = 0;
    const channelSender = {
      async sendText() {
        attempts += 1;
        if (attempts === 1) throw new Error('Meta no responde');
      },
      async sendTyping() {},
      async setProfile() {}
    };
    const { app, world } = await createHarness({ channelSender });
    await world.notifications.enqueue({ channel: 'messenger', recipient: 'psid-1', subject: null, body: 'Tu devolución fue aprobada.' });
    assert.equal(await app.jobs.deliverNotifications.execute(), 0);
    const [notification] = world.store.notifications;
    assert.equal(notification.status, 'pending');
    notification.nextAttemptAt = 0;
    assert.equal(await app.jobs.deliverNotifications.execute(), 1);
    assert.equal(notification.status, 'sent');
  });

  it('siempre pide la captura aunque el modelo o las instrucciones de pago no la mencionen', async () => {
    const steps = [...prepare, { toolCalls: [toolCall('create_order', { confirmed_by_customer: true })] }, { text: 'Perfecto.' }, { toolCalls: [toolCall('get_my_orders', {})] }, { text: 'Está en espera.' }];
    const { app } = await createHarness({ steps, settings: { paymentInstructions: 'yapea al 900000000.' } });
    await send(app, 'quiero 2 cementos');
    const reply = (await send(app, 'sí, confirmo')).reply;
    assert.match(reply, /Tu pedido está en proceso\. Para registrarlo, yapea al 900000000\. Luego envía aquí la foto de tu captura/);
    assert.match(reply, /Si no la recibimos en 2 horas, tu pedido se cancelará automáticamente por falta de pago/);
    assert.match((await send(app, '¿cómo va mi pedido?')).reply, /envía aquí la foto de tu captura/);
  });

  it('no pide la captura después de cancelar', async () => {
    const cancel = async (request) => llmResponse({ toolCalls: [toolCall('get_my_orders', {}), toolCall('cancel_order', { order_code: request.instructions.match(/PED-\d{6}-[0-9A-F]{4}/)[0] })] });
    const { app } = await createHarness({ steps: [...prepare, { toolCalls: [toolCall('create_order', { confirmed_by_customer: true })] }, { text: 'Envía tu captura.' }, cancel, { text: 'Cancelado.' }] });
    await send(app, 'quiero 2 cementos');
    await send(app, 'sí, confirmo');
    assert.equal((await send(app, 'cancélalo')).reply, 'Cancelado.');
  });

});
