import { loadConfig } from '../src/main/config.js';
import { createContainer } from '../src/composition/container.js';

async function main() {
  const container = createContainer(loadConfig());
  try {
    await container.syncKnowledge.execute();
  } finally {
    await container.close();
  }
}

main().catch((error) => {
  console.error(`Falló la sincronización de la base de conocimiento: ${error.message}`);
  if (error.cause) console.error(`Causa: ${error.cause.message}`);
  process.exitCode = 1;
});
