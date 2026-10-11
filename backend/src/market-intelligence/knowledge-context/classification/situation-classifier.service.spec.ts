import { SituationClassifierService } from './situation-classifier.service';

describe('SituationClassifierService', () => {
  it('does not classify empty evidence as directional', () => {
    expect(
      new SituationClassifierService().classify(
        [],
        ['NEWS_INTELLIGENCE'],
        'NOT_CONFIGURED',
      ),
    ).toMatchObject({
      direction: 'UNKNOWN',
      evidenceAlignment: 'INSUFFICIENT',
      dataCoverage: 'INSUFFICIENT',
    });
  });
});
