import { repositoryContracts } from '../../contracts/repositories.contract.js';
import { createMysqlWorld } from '../../support/mysql-world.js';

repositoryContracts('MySQL', () => createMysqlWorld());
