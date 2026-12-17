import { reactAdapter } from './adapters';
import { describeMatrix } from './matrix';

describeMatrix(reactAdapter, ['update'], true);
