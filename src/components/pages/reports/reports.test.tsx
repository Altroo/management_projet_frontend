import { type ChangeEvent, type ReactNode } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { format } from 'date-fns';
import ReportsClient from './reports';
import { fetchReportPdf } from '@/utils/fileDownload';

const mockOpenPdf = jest.fn();
const mockPdf = { blob: new Blob(['pdf'], { type: 'application/pdf' }), filename: 'rapport.pdf' };
jest.mock('@/providers/pdfPreviewProvider', () => ({ usePdfPreview: () => mockOpenPdf }));

const mockProjects = [
	{ id: 7, nom: 'Projet Sept', date_debut: '2026-05-01' },
	{ id: 8, nom: 'Projet Huit', date_debut: '2026-01-01' },
];

jest.mock('@mui/x-date-pickers/DatePicker', () => ({
	DatePicker: ({
		label,
		value,
		onChange,
	}: {
		label: string;
		value: Date | null;
		onChange: (value: Date | null) => void;
	}) => (
		<input
			aria-label={label}
			type="date"
			value={value ? format(value, 'yyyy-MM-dd') : ''}
			onChange={(event) => onChange(event.target.value ? new Date(`${event.target.value}T00:00:00`) : null)}
		/>
	),
}));
jest.mock('@mui/x-date-pickers/LocalizationProvider', () => ({
	LocalizationProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
jest.mock('@/components/layouts/navigationBar/navigationBar', () => ({
	__esModule: true,
	default: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
jest.mock('@/components/layouts/protected/protected', () => ({
	Protected: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
jest.mock('@/components/shared/pdfLanguageModal/pdfLanguageModal', () => ({
	__esModule: true,
	default: ({ onSelectLanguage }: { onSelectLanguage: (language: 'fr' | 'en') => void }) => (
		<>
			<button onClick={() => onSelectLanguage('fr')}>Français</button>
			<button onClick={() => onSelectLanguage('en')}>Anglais</button>
		</>
	),
}));
jest.mock('@/components/formikElements/customAutoCompleteSelect/customAutoCompleteSelect', () => ({
	__esModule: true,
	default: ({
		label,
		items,
		value,
		onChange,
	}: {
		label: string;
		items: { code: string; value: string }[];
		value: { code: string; value: string };
		onChange: (event: ChangeEvent<HTMLSelectElement>, value: { code: string; value: string } | null) => void;
	}) => (
		<select
			aria-label={label}
			value={value.code}
			onChange={(event) => onChange(event, items.find((item) => item.code === event.target.value) ?? null)}
		>
			{items.map((item) => (
				<option key={item.code} value={item.code}>
					{item.value}
				</option>
			))}
		</select>
	),
}));
jest.mock('@/contexts/InitContext', () => ({ useInitAccessToken: () => 'token' }));
jest.mock('@/store/services/project', () => ({
	useGetProjectsListQuery: () => ({ data: mockProjects, isLoading: false }),
}));
jest.mock('@/utils/fileDownload', () => ({
	...jest.requireActual('@/utils/fileDownload'),
	fetchReportPdf: jest.fn(),
}));
jest.mock('@/utils/routes', () => ({
	REPORTS_DOWNLOAD: (
		language: string,
		filters: { dateFrom: string; dateTo: string; projectId?: number; includeEstimates?: boolean },
	) =>
		`/api/reports/pdf?language=${language}&from=${filters.dateFrom}&to=${filters.dateTo}&project=${filters.projectId ?? ''}${filters.includeEstimates ? '&include_estimates=true' : ''}`,
}));
jest.mock('@/utils/hooks', () => ({
	useToast: () => ({ onError: jest.fn() }),
	useLanguage: () => ({
		t: {
			quotes: { reportOption: 'Comparer le budget', reportHelp: 'Cumul du projet à ce jour' },
			projects: { noProjectFound: 'Aucun projet trouvé' },
			aiAssistant: { translateToFrench: 'Français', translateToEnglish: 'Anglais' },
			reports: {
				title: 'Rapports',
				description: 'Description',
				configuration: 'Configuration du rapport',
				periodHelp: 'Aide',
				startDate: 'Date de début',
				endDate: 'Date de fin',
				scope: 'Périmètre',
				allProjects: 'Tous les projets',
				generate: 'Générer le PDF',
				invalidPeriod: 'Période invalide',
				generationError: 'Erreur',
				preparingReport: 'Préparation du rapport',
				translatingAndGenerating: 'Étape 1 sur 2 · Traduction et génération',
				loadingPreview: 'Étape 2 sur 2 · Chargement de l’aperçu',
				generationProgress: 'Progression',
				progressHelp: 'Les valeurs protégées restent inchangées.',
			},
		},
	}),
}));

describe('ReportsClient', () => {
	beforeEach(() => {
		jest.clearAllMocks();
		(fetchReportPdf as jest.Mock).mockResolvedValue(mockPdf);
	});

	it('validates dates and opens the selected report in the PDF preview', async () => {
		render(<ReportsClient />);
		fireEvent.change(screen.getByLabelText('Date de début'), { target: { value: '2026-03-01' } });
		fireEvent.change(screen.getByLabelText('Date de fin'), { target: { value: '2026-03-31' } });
		fireEvent.click(screen.getByRole('button', { name: 'Générer le PDF' }));
		await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Français' })));

		await waitFor(() =>
			expect(fetchReportPdf).toHaveBeenCalledWith(
				'/api/reports/pdf?language=fr&from=2026-03-01&to=2026-03-31&project=',
				expect.objectContaining({ onResponseReady: expect.any(Function) }),
			),
		);
		expect(mockOpenPdf).toHaveBeenCalledWith(mockPdf.blob, mockPdf.filename);
	});

	it('shows translation, PDF generation, and preview loading progress explicitly', async () => {
		let resolveDownload: () => void = () => undefined;
		let notifyResponseReady: () => void = () => undefined;
		(fetchReportPdf as jest.Mock).mockImplementation(
			(_url: string, options: { onResponseReady: () => void }) =>
				new Promise<typeof mockPdf>((resolve) => {
					resolveDownload = () => resolve(mockPdf);
					notifyResponseReady = options.onResponseReady;
				}),
		);
		render(<ReportsClient />);

		fireEvent.click(screen.getByRole('button', { name: 'Générer le PDF' }));
		fireEvent.click(screen.getByRole('button', { name: 'Anglais' }));

		expect(await screen.findByText('Préparation du rapport: Anglais')).toBeInTheDocument();
		expect(screen.getByText('Étape 1 sur 2 · Traduction et génération')).toBeInTheDocument();
		expect(screen.getByRole('progressbar', { name: 'Progression' })).toBeInTheDocument();

		act(() => notifyResponseReady());
		expect(await screen.findByText('Étape 2 sur 2 · Chargement de l’aperçu')).toBeInTheDocument();

		await act(async () => resolveDownload());
		await waitFor(() => expect(screen.queryByRole('progressbar', { name: 'Progression' })).not.toBeInTheDocument());
	});

	it('keeps a generation failure visible on the report page', async () => {
		(fetchReportPdf as jest.Mock).mockRejectedValueOnce({ data: { message: 'Model unavailable' } });
		render(<ReportsClient />);

		fireEvent.click(screen.getByRole('button', { name: 'Générer le PDF' }));
		fireEvent.click(screen.getByRole('button', { name: 'Anglais' }));

		expect(await screen.findByText('Model unavailable')).toBeInTheDocument();
	});

	it('explains an invalid period on click without starting generation', async () => {
		jest.spyOn(window, 'scrollTo').mockImplementation(() => {});
		render(<ReportsClient />);
		fireEvent.change(screen.getByLabelText('Date de début'), { target: { value: '2026-04-02' } });
		fireEvent.change(screen.getByLabelText('Date de fin'), { target: { value: '2026-04-01' } });

		expect(screen.getByText('Période invalide')).toBeInTheDocument();
		const button = screen.getByRole('button', { name: 'Générer le PDF' });
		expect(button).toBeEnabled();
		fireEvent.click(button);
		expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
		expect(fetchReportPdf).not.toHaveBeenCalled();
		await act(async () => {});
	});

	it('defaults all projects to the earliest project start date and keeps it editable', async () => {
		render(<ReportsClient />);

		await waitFor(() => expect(screen.getByLabelText('Date de début')).toHaveValue('2026-01-01'));
		fireEvent.change(screen.getByLabelText('Date de début'), { target: { value: '2026-02-15' } });

		expect(screen.getByLabelText('Date de début')).toHaveValue('2026-02-15');
	});

	it('defaults a selected project to its own start date and keeps it editable', async () => {
		render(<ReportsClient />);

		fireEvent.change(screen.getByLabelText('Périmètre'), { target: { value: '7' } });
		await waitFor(() => expect(screen.getByLabelText('Date de début')).toHaveValue('2026-05-01'));
		fireEvent.change(screen.getByLabelText('Date de début'), { target: { value: '2026-05-15' } });

		expect(screen.getByLabelText('Date de début')).toHaveValue('2026-05-15');
	});

	it('restores the earliest project date when switching back to all projects', async () => {
		render(<ReportsClient />);

		fireEvent.change(screen.getByLabelText('Périmètre'), { target: { value: '7' } });
		await waitFor(() => expect(screen.getByLabelText('Date de début')).toHaveValue('2026-05-01'));
		fireEvent.change(screen.getByLabelText('Périmètre'), { target: { value: '' } });

		await waitFor(() => expect(screen.getByLabelText('Date de début')).toHaveValue('2026-01-01'));
	});
	it('includes the budget comparison only when selected for a project', async () => {
		render(<ReportsClient />);
		expect(screen.queryByLabelText('Comparer le budget')).not.toBeInTheDocument();
		fireEvent.change(screen.getByLabelText('Périmètre'), { target: { value: '7' } });
		const checkbox = screen.getByLabelText('Comparer le budget');
		expect(checkbox).not.toBeChecked();
		fireEvent.click(checkbox);
		fireEvent.click(screen.getByRole('button', { name: 'Générer le PDF' }));
		await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Français' })));
		await waitFor(() =>
			expect(fetchReportPdf).toHaveBeenCalledWith(
				expect.stringContaining('include_estimates=true'),
				expect.anything(),
			),
		);
	});
});
