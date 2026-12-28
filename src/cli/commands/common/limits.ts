import { positiveIntegerOption } from '../../../lib/common/index.ts';

export const MAX_NUMERIC_OPTION = 2_147_483;
export const limitOption = positiveIntegerOption('limit', MAX_NUMERIC_OPTION);
