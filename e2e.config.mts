import type {E2EConfig} from 'e2e';
import {web} from '@e2e-dev/web';
export default {
 tests:'tests/tester-army/*.e2e.ts',workers:1,cleanupTimeout:60000,timeout:120000,cache:'off',
 targets:[{name:'chromium',engine:web(),app:{url:'http://127.0.0.1:0/web/',command:{executable:'node',args:['scripts/server.mjs','{port}'],log:'.e2e/logs/server.log'}}}],
} satisfies E2EConfig;
