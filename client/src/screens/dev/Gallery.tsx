import { Button, Card, Chip, Grid, SectionHeader, Stack } from '../../ui/layout';
import { SkeletonList } from '../../ui/SkeletonList';
import { Toast } from '../../ui/Toast';

export function Gallery() {
  return <div style={{ maxWidth: '960px', margin: '0 auto', padding: '24px 16px 120px' }}>
    <Stack>
      <SectionHeader description="Alignment checks for short and long content.">Wobbly Chores · component gallery</SectionHeader>
      <Grid min={150}>
        {['A short title', 'A title that wraps to two lines', 'A much longer title that should be clamped while its card footer stays aligned'].map((title, index) =>
          <Card key={title} footer={<Button>Choose item</Button>}>
            <div style={{ aspectRatio: '1', display: 'grid', placeItems: 'center', borderRadius: '12px', background: 'var(--kc-accent-grape-soft)', marginBottom: '16px', fontSize: '42px' }} aria-hidden="true">{['🐾', '🏡', '🧹'][index]}</div>
            <h3>{title}</h3>
            <Chip>{[40, 120, 300][index]} coins</Chip>
            <p>{index === 2 ? 'This longer description checks that the grid stretches every card and keeps the action buttons on the same baseline.' : 'A cozy addition to your collection.'}</p>
          </Card>
        )}
      </Grid>
      <SectionHeader description="Static when reduced motion is requested.">Loading and feedback</SectionHeader>
      <SkeletonList count={2} label="Example loading state" />
      <Toast toast={{ id: 'example', message: 'Saved! One small step at a time.', tone: 'success' }} onDismiss={() => {}} />
    </Stack>
  </div>;
}
