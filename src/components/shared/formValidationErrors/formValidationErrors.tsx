import { Alert, Typography } from '@mui/material';
import { useLanguage } from '@/utils/hooks';

export default function FormValidationErrors({
	errors,
	labels,
}: {
	errors: Record<string, unknown>;
	labels: Record<string, string>;
}) {
	const { t } = useLanguage();
	const entries = Object.entries(errors).filter(
		(entry): entry is [string, string] => typeof entry[1] === 'string' && Boolean(entry[1]),
	);
	if (!entries.length) return null;
	return (
		<Alert severity="error" sx={{ my: 2 }}>
			<Typography variant="subtitle2" sx={{ fontWeight: 600 }}>
				{t.common.validationErrorsDetected}
			</Typography>
			<ul style={{ margin: '8px 0', paddingLeft: 20 }}>
				{entries.map(([key, message]) => (
					<li key={key}>
						<strong>{labels[key] ?? t.errors.errorOccurred}</strong> : {message}
					</li>
				))}
			</ul>
		</Alert>
	);
}
