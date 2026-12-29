import { Pipeline } from '@fdw-kit/pipeline';
import * as turn from '@fdw-tgk/turn';

// The links to fdw-kit and fdw-tgk, until this package has code of its own to
// test.
describe('the layers below', () => {
  it('runs a pipeline of fdw-kit', async () => {
    const { value } = await new Pipeline<{ hp: number }>().run({ hp: 8 });
    expect(value).toEqual({ hp: 8 });
  });

  it('loads fdw-tgk', () => {
    expect(turn).toBeDefined();
  });
});
