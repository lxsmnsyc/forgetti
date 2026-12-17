import { reactAdapter } from './adapters';
import { REACT_SCENARIOS, describeMatrix } from './matrix';

describeMatrix(reactAdapter, REACT_SCENARIOS, false);
