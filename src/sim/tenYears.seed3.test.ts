import { describeTenYears } from './testing/tenYears';

// The decade's scenarios are split by seed, one file each, so they run in parallel (see `testing/tenYears.ts`).
describeTenYears(3, { always: true });
