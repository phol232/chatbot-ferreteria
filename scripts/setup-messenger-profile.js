import { loadConfig } from '../src/main/config.js';
import { GraphApiSender } from '../src/features/channels/messenger/adapters/outbound/graph-api.sender.js';
import { GET_STARTED_PAYLOAD } from '../src/features/channels/messenger/adapters/inbound/http/webhook-event.mapper.js';
import { GREETING } from '../src/features/conversation/domain/phrases.js';

async function main() {
  const { meta } = loadConfig(['meta']);
  if (!meta.enabled) {
    console.log('Messenger no está configurado: no se modifica el perfil.');
    return;
  }
  const sender = new GraphApiSender({ pageAccessToken: meta.pageAccessToken, graphApiVersion: meta.graphApiVersion });
  await sender.setProfile({
    get_started: { payload: GET_STARTED_PAYLOAD },
    greeting: [{ locale: 'default', text: GREETING }]
  });
  console.log('Perfil de Messenger configurado: botón "Empezar" y texto de bienvenida.');
}

main().catch((error) => {
  console.error(`Falló la configuración del perfil de Messenger: ${error.message}`);
  if (error.cause) console.error(`Causa: ${error.cause.message}`);
  process.exitCode = 1;
});
