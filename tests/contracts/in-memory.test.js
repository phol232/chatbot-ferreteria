import { repositoryContracts } from './repositories.contract.js';
import { vectorStoreContract } from './vector-store.contract.js';
import { createInMemoryWorld } from '../support/in-memory/world.js';
import { InMemoryVectorStore } from '../support/in-memory/vector-store.js';

repositoryContracts('in-memory', async () => createInMemoryWorld());
vectorStoreContract('in-memory', async ({ dimensions }) => ({ store: new InMemoryVectorStore({ dimensions }) }));
