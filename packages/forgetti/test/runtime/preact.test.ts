import { preactAdapter } from './adapters';
import { PREACT_SCENARIOS, describeMatrix } from './matrix';

describeMatrix(preactAdapter, PREACT_SCENARIOS, false);
