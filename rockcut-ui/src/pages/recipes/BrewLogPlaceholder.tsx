import { Link as RouterLink, useParams } from 'react-router-dom'
import { Button, Paper, Typography } from '@mui/material'
import PageHeader from '../../components/PageHeader'

// D68 Stop 3: the editor's Show Brew Log opens this route; the printed
// sheet comes in Stop 4.
export default function BrewLogPlaceholder() {
  const { id, vid } = useParams<{ id: string; vid: string }>()
  return (
    <>
      <PageHeader breadcrumbs={[{ label: 'Recipes', to: '/recipes' }, { label: 'Brew Log' }]} title="Brew Log" />
      <Paper variant="outlined" sx={{ p: 3 }} data-testid="brew-log-placeholder">
        <Typography sx={{ mb: 2 }}>Brew Log comes next.</Typography>
        <Button variant="outlined" component={RouterLink} to={`/recipes/${id}/versions/${vid}`}>
          Back to the recipe
        </Button>
      </Paper>
    </>
  )
}
