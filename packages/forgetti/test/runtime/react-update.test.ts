import { reactAdapter } from './adapters';
import { describeMatrix } from './matrix';

// `update` takes 11 waits of 400 ms, four runs each. It has its own file to run in parallel.
describeMatrix(reactAdapter, ['update'], false);
