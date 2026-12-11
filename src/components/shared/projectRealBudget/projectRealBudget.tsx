'use client';

import { ExportableDataGrid } from '@/components/shared/gridExport/exportableDataGrid';
import { useFormik } from 'formik';
import { toFormikValidate } from 'zod-formik-adapter';
import { realBudgetEntrySchema } from '@/utils/formValidationSchemas';
import FormValidationErrors from '@/components/shared/formValidationErrors/formValidationErrors';
import { runWithCleanup } from '@/utils/runWithCleanup';
import {
	useEffect,
	useImperativeHandle,
	useState,
	useRef,
	type ChangeEvent,
	type Dispatch,
	type FC,
	type HTMLAttributes,
	type MouseEvent,
	type ReactNode,
	type Ref,
	type SetStateAction,
} from 'react';
import {
	Box,
	Button,
	Card,
	CardContent,
	Chip,
	Divider,
	IconButton,
	InputAdornment,
	LinearProgress,
	Stack,
	TextField,
	Tooltip,
	Typography,
} from '@mui/material';
import { ThemeProvider } from '@/providers/scopedThemeProvider';
import {
	AccountBalanceWallet as BudgetIcon,
	Add as AddIcon,
	Assignment as AssignmentIcon,
	AttachMoney as AttachMoneyIcon,
	CalendarMonth as CalendarMonthIcon,
	Delete as DeleteIcon,
	Notes as NotesIcon,
	Savings as ProfitIcon,
	TrendingDown as CostIcon,
	TrendingUp as RevenueIcon,
} from '@mui/icons-material';
import { DatePicker } from '@mui/x-date-pickers/DatePicker';
import type { GridColDef, GridRenderCellParams } from '@mui/x-data-grid';
import { useDataGridPagination } from '@/components/shared/paginatedDataGrid/useDataGridPagination';
import { frFR } from '@mui/x-data-grid/locales';
import { format, parseISO, isValid } from 'date-fns';
import {
	useCreateRealBudgetEntryMutation,
	useDeleteRealBudgetEntryMutation,
	useGetRealBudgetEntriesQuery,
} from '@/store/services/project';
import type { RealBudgetEntryFormValues } from '@/types/projectTypes';
import { extractApiErrorMessage, formatDate } from '@/utils/helpers';
import { getDefaultTheme, textInputTheme } from '@/utils/themes';
import { useLanguage, useToast } from '@/utils/hooks';
import AiAssistantControl from '@/components/shared/aiAssistantControl/aiAssistantControl';

const inputTheme = textInputTheme();
const draftDateFormat = 'dd/MM/y';

export type QueuedRealBudgetEntry = {
	id: string;
	date: string;
	stage: string;
	description: string;
	montant_client: string;
	montant_fournisseur: string;
	notes: string;
};

type ProjectRealBudgetCardProps = {
	projectId?: number;
	budgetInitial?: string | number;
	editable?: boolean;
	validationAttempted?: boolean;
	queuedEntries?: QueuedRealBudgetEntry[];
	setQueuedEntries?: Dispatch<SetStateAction<QueuedRealBudgetEntry[]>>;
	onValidationErrorsChange?: (errors: Record<string, string>) => void;
	onDraftStateChange?: (state: { hasInput: boolean; isComplete: boolean }) => void;
	ref?: Ref<ProjectRealBudgetCardHandle>;
};

export type ProjectRealBudgetDraftSubmitResult =
	| { status: 'empty' }
	| { status: 'invalid' }
	| { status: 'failed' }
	| { status: 'queued'; entry: QueuedRealBudgetEntry }
	| { status: 'saved' };

export type ProjectRealBudgetCardHandle = {
	submitDraft: () => Promise<ProjectRealBudgetDraftSubmitResult>;
};

type RealBudgetGridRow = {
	id: number | string;
	savedId?: number;
	date: string;
	stage: string;
	description: string;
	montant_client: string;
	montant_fournisseur: string;
	benefice: string;
	marge: string | number;
	isQueued?: boolean;
	isDraft?: boolean;
};

const today = () => new Date().toISOString().slice(0, 10);

const makeQueuedEntryId = () => {
	if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
		return crypto.randomUUID();
	}
	return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
};

const toNumber = (value: string | number | null | undefined) => {
	if (value === null || value === undefined || value === '') return 0;
	const parsed = Number(String(value).replace(',', '.'));
	return Number.isFinite(parsed) ? parsed : 0;
};

const toDecimalPayload = (value: string) => value.replace(',', '.');

const formatMoney = (value: string | number | null | undefined) =>
	`${toNumber(value).toLocaleString('fr-MA', { maximumFractionDigits: 2 })} MAD`;

const formatPercent = (value: string | number | null | undefined) => `${toNumber(value).toFixed(2)}%`;

export const buildRealBudgetEntryPayload = (
	projectId: number,
	entry: Pick<
		QueuedRealBudgetEntry,
		'date' | 'stage' | 'description' | 'montant_client' | 'montant_fournisseur' | 'notes'
	>,
): Omit<RealBudgetEntryFormValues, 'globalError'> => ({
	project: projectId,
	date: entry.date,
	stage: entry.stage.trim(),
	description: entry.description.trim(),
	montant_client: toDecimalPayload(entry.montant_client),
	montant_fournisseur: toDecimalPayload(entry.montant_fournisseur),
	notes: entry.notes ?? '',
});

const SummaryBox: FC<{ icon: ReactNode; label: string; value: string; tone: string }> = ({
	icon,
	label,
	value,
	tone,
}) => (
	<Box
		sx={{
			border: '1px solid',
			borderColor: 'divider',
			borderLeft: `4px solid ${tone}`,
			px: 1.5,
			py: 1.25,
			minHeight: 86,
			display: 'flex',
			flexDirection: 'column',
			justifyContent: 'space-between',
		}}
	>
		<Stack direction="row" spacing={1} sx={{ alignItems: 'center', color: tone }}>
			{icon}
			<Typography variant="caption" sx={{ color: 'text.secondary', textTransform: 'uppercase', letterSpacing: 0.6 }}>
				{label}
			</Typography>
		</Stack>
		<Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
			{value}
		</Typography>
	</Box>
);

const ProjectRealBudgetCard = ({
	projectId,
	budgetInitial = 0,
	editable = false,
	validationAttempted = false,
	queuedEntries = [],
	setQueuedEntries,
	onDraftStateChange,
	onValidationErrorsChange,
	ref,
}: ProjectRealBudgetCardProps) => {
	const { t } = useLanguage();
	const { onSuccess, onError } = useToast();
	const {
		data = [],
		isLoading,
		refetch,
	} = useGetRealBudgetEntriesQuery({ project: projectId }, { skip: !projectId, refetchOnMountOrArgChange: true });
	const [createEntry] = useCreateRealBudgetEntryMutation();
	const [deleteEntry] = useDeleteRealBudgetEntryMutation();
	const formik = useFormik({
		initialValues: {
			date: today(),
			stage: '',
			description: '',
			notes: '',
			montant_client: '',
			montant_fournisseur: '',
		},
		validate: toFormikValidate(realBudgetEntrySchema),
		validateOnMount: true,
		onSubmit: () => {},
	});
	const {
		date,
		stage,
		description,
		notes,
		montant_client: montantClient,
		montant_fournisseur: montantFournisseur,
	} = formik.values;
	const setDate = (value: string) => void formik.setFieldValue('date', value);
	const setStage = (value: string) => void formik.setFieldValue('stage', value);
	const setDescription = (value: string) => void formik.setFieldValue('description', value);
	const setNotes = (value: string) => void formik.setFieldValue('notes', value);
	const setMontantClient = (value: string) => void formik.setFieldValue('montant_client', value);
	const setMontantFournisseur = (value: string) => void formik.setFieldValue('montant_fournisseur', value);
	const submissionLock = useRef(false);
	const cardRef = useRef<HTMLDivElement>(null);
	const [isPending, setIsPending] = useState(false);
	const [paginationModel, setPaginationModel] = useDataGridPagination(5, 'real_budget');
	const [draftValidationAttempted, setDraftValidationAttempted] = useState(false);

	const sortedRows = [...data].sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);

	const sortedQueuedRows = [...queuedEntries].sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));

	const hasDraftInput = Boolean(
		stage.trim() || description.trim() || notes.trim() || montantClient || montantFournisseur,
	);
	const canSubmit = realBudgetEntrySchema.safeParse(formik.values).success;
	const shouldShowDraftErrors = draftValidationAttempted || (validationAttempted && hasDraftInput);
	const draftErrors = {
		date: shouldShowDraftErrors ? formik.errors.date : undefined,
		stage: shouldShowDraftErrors ? formik.errors.stage : undefined,
		montantClient: shouldShowDraftErrors ? formik.errors.montant_client : undefined,
		montantFournisseur: shouldShowDraftErrors ? formik.errors.montant_fournisseur : undefined,
	};
	useEffect(() => {
		onValidationErrorsChange?.(shouldShowDraftErrors ? formik.errors : {});
	}, [formik.errors, onValidationErrorsChange, shouldShowDraftErrors]);
	const showValidationFailure = () => {
		onError(t.users.fixValidationErrors);
		if (onValidationErrorsChange) window.scrollTo({ top: 0, behavior: 'smooth' });
		else cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
	};

	const savedAndQueuedRows = (() => {
		const queuedRows = sortedQueuedRows.map((row) => {
			const benefice = toNumber(row.montant_client) - toNumber(row.montant_fournisseur);
			const marge = toNumber(row.montant_client) ? (benefice / toNumber(row.montant_client)) * 100 : 0;
			return {
				id: `queued-${row.id}`,
				date: row.date,
				stage: row.stage,
				description: row.description,
				montant_client: row.montant_client,
				montant_fournisseur: row.montant_fournisseur,
				benefice: String(benefice),
				marge,
				isQueued: true,
			};
		});
		const savedRows = sortedRows.map((row) => ({
			id: row.id,
			savedId: row.id,
			date: row.date,
			stage: row.stage,
			description: row.description ?? '',
			montant_client: row.montant_client,
			montant_fournisseur: row.montant_fournisseur,
			benefice: row.benefice,
			marge: row.marge,
		}));
		return [...queuedRows, ...savedRows];
	})();

	const gridRows = (() => {
		if (!editable) return savedAndQueuedRows;

		const draftBenefice = toNumber(montantClient) - toNumber(montantFournisseur);
		const draftMarge = toNumber(montantClient) ? (draftBenefice / toNumber(montantClient)) * 100 : 0;
		return [
			{
				id: 'draft-real-budget-entry',
				date,
				stage,
				description,
				montant_client: montantClient,
				montant_fournisseur: montantFournisseur,
				benefice: String(draftBenefice),
				marge: draftMarge,
				isDraft: true,
			},
			...savedAndQueuedRows,
		];
	})();

	const hasRows = gridRows.length > 0;

	const summary = (() => {
		const totalRevenue = savedAndQueuedRows.reduce((sum, row) => sum + toNumber(row.montant_client), 0);
		const totalCost = savedAndQueuedRows.reduce((sum, row) => sum + toNumber(row.montant_fournisseur), 0);
		const profit = totalRevenue - totalCost;
		const margin = totalRevenue ? (profit / totalRevenue) * 100 : 0;
		const gap = toNumber(budgetInitial) - totalCost;
		return { totalRevenue, totalCost, profit, margin, gap };
	})();

	const resetFields = () => {
		formik.resetForm({
			values: { date: today(), stage: '', description: '', notes: '', montant_client: '', montant_fournisseur: '' },
		});
	};

	const buildDraftEntry = (): QueuedRealBudgetEntry => ({
		id: makeQueuedEntryId(),
		date,
		stage: stage.trim(),
		description: description.trim(),
		montant_client: montantClient,
		montant_fournisseur: montantFournisseur,
		notes,
	});

	const handleAdd = async (options: { silent?: boolean } = {}): Promise<ProjectRealBudgetDraftSubmitResult> => {
		if (!editable || (options.silent && !hasDraftInput)) return { status: 'empty' };
		if (submissionLock.current || isPending || isLoading) return { status: 'failed' };
		submissionLock.current = true;
		return await runWithCleanup(
			async () => {
				setDraftValidationAttempted(true);
				const errors = await formik.validateForm();
				if (Object.keys(errors).length) {
					showValidationFailure();
					return { status: 'invalid' };
				}

				const entry = buildDraftEntry();

				if (!projectId) {
					setQueuedEntries?.((current) => [...current, entry]);
					setPaginationModel((current) => ({ ...current, page: 0 }));
					resetFields();
					setDraftValidationAttempted(false);
					return { status: 'queued', entry };
				}

				setIsPending(true);
				return await runWithCleanup(
					async () => {
						try {
							await createEntry({ data: buildRealBudgetEntryPayload(projectId, entry) }).unwrap();
							await refetch();
							setPaginationModel((current) => ({ ...current, page: 0 }));
							resetFields();
							setDraftValidationAttempted(false);
							if (!options.silent) {
								onSuccess(t.realBudget.entryAddedSuccess);
							}
							return { status: 'saved' };
						} catch (err) {
							const message = extractApiErrorMessage(err, t.realBudget.entryAddError);
							formik.setFieldError('globalError', message);
							showValidationFailure();
							return { status: 'failed' };
						}
					},
					() => setIsPending(false),
				);
			},
			() => {
				submissionLock.current = false;
			},
		);
	};

	useImperativeHandle(ref, () => ({
		submitDraft: () => handleAdd({ silent: true }),
	}));

	useEffect(() => {
		onDraftStateChange?.({ hasInput: hasDraftInput, isComplete: canSubmit });
	}, [canSubmit, hasDraftInput, onDraftStateChange]);

	const handleDelete = async (id: number) => {
		if (!editable) return;
		setIsPending(true);
		await runWithCleanup(
			async () => {
				try {
					await deleteEntry({ id }).unwrap();
					await refetch();
					onSuccess(t.realBudget.entryDeletedSuccess);
				} catch (err) {
					onError(extractApiErrorMessage(err, t.realBudget.entryDeleteError));
				}
			},
			() => {
				setIsPending(false);
			},
		);
	};

	const handleRemoveQueued = (id: string) => {
		setQueuedEntries?.((current) => current.filter((row) => row.id !== id));
	};

	const amountInput = (setter: (value: string) => void) => (event: ChangeEvent<HTMLInputElement>) => {
		if (/^(0|[1-9]\d*)?([.,]\d*)?$/.test(event.target.value)) setter(event.target.value);
	};

	const columns: GridColDef<RealBudgetGridRow>[] = (() => {
		const draftDate = date ? parseISO(date) : null;
		const formattedDraftDate = draftDate && isValid(draftDate) ? format(draftDate, draftDateFormat) : '';
		const gridPlainInputSx = {
			'& .MuiInputBase-root': {
				fontFamily: 'Poppins',
				fontSize: '14px',
			},
			'& .MuiInputBase-input': {
				py: 0,
			},
			'& .MuiInputBase-input::placeholder': {
				opacity: 0.7,
			},
		};

		const stopGridClick = (event: MouseEvent) => event.stopPropagation();

		const draftTextInput = ({
			value,
			onChange,
			placeholder,
			icon,
			inputMode,
			align = 'left',
			error,
		}: {
			value: string;
			onChange: (event: ChangeEvent<HTMLInputElement>) => void;
			placeholder: string;
			icon: ReactNode;
			inputMode?: HTMLAttributes<HTMLInputElement>['inputMode'];
			align?: 'left' | 'right';
			error?: string;
		}) => (
			<TextField
				variant="standard"
				value={value}
				onChange={onChange}
				placeholder={placeholder}
				error={Boolean(error)}
				helperText={error}
				disabled={isPending || isLoading}
				slotProps={{
					input: {
						disableUnderline: true,
						startAdornment: (
							<InputAdornment position="start" sx={{ color: error ? 'error.main' : 'text.secondary' }}>
								{icon}
							</InputAdornment>
						),
					},
					htmlInput: { 'aria-label': placeholder, inputMode, style: { textAlign: align } },
				}}
				fullWidth
				onClick={stopGridClick}
				sx={{
					...gridPlainInputSx,
					'& .MuiInputBase-input': {
						py: 0,
						color: error ? 'error.main' : 'text.primary',
					},
					'& .MuiInputBase-input::placeholder': {
						color: error ? 'error.main' : 'text.secondary',
						opacity: error ? 0.65 : 0.7,
					},
				}}
			/>
		);

		return [
			{
				field: 'date',
				valueFormatter: (value: string, row: RealBudgetGridRow) => row.isDraft ? formattedDraftDate : formatDate(value || null),
				headerName: t.common.date,
				minWidth: 150,
				flex: 0.8,
				sortable: false,
				filterable: false,
				renderCell: (params: GridRenderCellParams<RealBudgetGridRow, string>) =>
					params.row.isDraft ? (
						<Box sx={{ width: '100%' }} onClick={stopGridClick}>
							<ThemeProvider theme={inputTheme}>
								<DatePicker
									label={`${t.common.date} *`}
									format={draftDateFormat}
									value={draftDate}
									onChange={(nextDate) => setDate(nextDate && isValid(nextDate) ? format(nextDate, 'yyyy-MM-dd') : '')}
									disabled={isPending || isLoading}
									slotProps={{
										textField: {
											variant: 'standard',
											fullWidth: true,
											error: Boolean(draftErrors.date),
											helperText: draftErrors.date,
											slotProps: {
												input: {
													disableUnderline: true,
													startAdornment: (
														<InputAdornment
															position="start"
															sx={{ color: draftErrors.date ? 'error.main' : 'text.secondary' }}
														>
															<CalendarMonthIcon fontSize="small" />
														</InputAdornment>
													),
												},
											},
											sx: {
												...gridPlainInputSx,
												'& .MuiFormLabel-root': {
													color: draftErrors.date ? 'error.main' : 'text.secondary',
												},
												'& .MuiInputBase-input': {
													py: 0,
													color: draftErrors.date ? 'error.main' : 'text.primary',
												},
											},
										},
									}}
								/>
							</ThemeProvider>
						</Box>
					) : (
						formatDate(params.value ?? null)
					),
			},
			{
				field: 'stage',
				valueFormatter: (value: string, row: RealBudgetGridRow) => row.isDraft ? stage : [value, row.isQueued && t.realBudget.pendingSave].filter(Boolean).join(' '),
				headerName: t.realBudget.stage,
				minWidth: 180,
				flex: 0.95,
				sortable: false,
				filterable: false,
				renderCell: (params: GridRenderCellParams<RealBudgetGridRow, string>) =>
					params.row.isDraft ? (
						draftTextInput({
							value: stage,
							onChange: (event) => setStage(event.target.value),
							placeholder: `${t.realBudget.stage} *`,
							icon: <AssignmentIcon fontSize="small" />,
							error: draftErrors.stage,
						})
					) : (
						<Stack direction="row" spacing={1} sx={{ alignItems: 'center', minWidth: 0 }}>
							<Typography variant="body2" noWrap>
								{params.value}
							</Typography>
							{params.row.isQueued ? (
								<Chip size="small" color="warning" variant="outlined" label={t.realBudget.pendingSave} />
							) : null}
						</Stack>
					),
			},
			{
				field: 'description',
				valueFormatter: (value: string, row: RealBudgetGridRow) => row.isDraft ? description : (value || '-'),
				headerName: t.common.description,
				minWidth: 220,
				flex: 1.2,
				sortable: false,
				filterable: false,
				renderCell: (params: GridRenderCellParams<RealBudgetGridRow, string>) =>
					params.row.isDraft ? (
						<Stack direction="row" spacing={0.25} sx={{ alignItems: 'center', width: '100%' }}>
							{draftTextInput({
								value: description,
								onChange: (event) => setDescription(event.target.value),
								placeholder: t.common.description,
								icon: <NotesIcon fontSize="small" />,
								error: shouldShowDraftErrors ? formik.errors.description : undefined,
							})}
							<AiAssistantControl value={description} onApply={setDescription} context="real_budget" compact />
						</Stack>
					) : (
						<Typography variant="body2" noWrap>
							{params.value || '-'}
						</Typography>
					),
			},
			{
				field: 'montant_client',
				valueFormatter: (value: string, row: RealBudgetGridRow) => row.isDraft ? montantClient : formatMoney(value),
				headerName: t.realBudget.clientAmount,
				minWidth: 170,
				flex: 0.9,
				align: 'right',
				headerAlign: 'right',
				sortable: false,
				filterable: false,
				renderCell: (params: GridRenderCellParams<RealBudgetGridRow, string>) =>
					params.row.isDraft
						? draftTextInput({
								value: montantClient,
								onChange: amountInput(setMontantClient),
								placeholder: `${t.realBudget.clientAmount} *`,
								icon: <AttachMoneyIcon fontSize="small" />,
								inputMode: 'decimal',
								align: 'right',
								error: draftErrors.montantClient,
							})
						: formatMoney(params.value),
			},
			{
				field: 'montant_fournisseur',
				valueFormatter: (value: string, row: RealBudgetGridRow) => row.isDraft ? montantFournisseur : formatMoney(value),
				headerName: t.realBudget.supplierAmount,
				minWidth: 180,
				flex: 0.95,
				align: 'right',
				headerAlign: 'right',
				sortable: false,
				filterable: false,
				renderCell: (params: GridRenderCellParams<RealBudgetGridRow, string>) =>
					params.row.isDraft
						? draftTextInput({
								value: montantFournisseur,
								onChange: amountInput(setMontantFournisseur),
								placeholder: `${t.realBudget.supplierAmount} *`,
								icon: <AttachMoneyIcon fontSize="small" />,
								inputMode: 'decimal',
								align: 'right',
								error: draftErrors.montantFournisseur,
							})
						: formatMoney(params.value),
			},
			{
				field: 'benefice',
				valueFormatter: (value: string, row: RealBudgetGridRow) => row.isDraft && (!montantClient || !montantFournisseur) ? '-' : formatMoney(value),
				headerName: t.realBudget.operationProfit,
				minWidth: 145,
				flex: 0.85,
				align: 'right',
				headerAlign: 'right',
				sortable: false,
				filterable: false,
				renderCell: (params: GridRenderCellParams<RealBudgetGridRow, string>) =>
					params.row.isDraft && (!montantClient || !montantFournisseur) ? (
						<Typography variant="body2" color="text.secondary">
							-
						</Typography>
					) : (
						<Typography
							component="span"
							variant="body2"
							color={toNumber(params.value) < 0 ? 'error.main' : 'success.main'}
							sx={{ fontWeight: 700 }}
						>
							{formatMoney(params.value)}
						</Typography>
					),
			},
			{
				field: 'marge',
				valueFormatter: (value: string | number, row: RealBudgetGridRow) => row.isDraft && (!montantClient || !montantFournisseur) ? '-' : formatPercent(value),
				headerName: t.projects.margin,
				minWidth: 105,
				flex: 0.6,
				align: 'right',
				headerAlign: 'right',
				sortable: false,
				filterable: false,
				renderCell: (params: GridRenderCellParams<RealBudgetGridRow, string | number>) =>
					params.row.isDraft && (!montantClient || !montantFournisseur) ? '-' : formatPercent(params.value),
			},
			...(editable
				? [
						{
							field: 'actions',
							headerName: t.common.actions,
							minWidth: 90,
							sortable: false,
							filterable: false,
							disableColumnMenu: true,
							align: 'right' as const,
							headerAlign: 'right' as const,
							renderCell: (params: GridRenderCellParams<RealBudgetGridRow>) => (
								<Tooltip title={t.common.delete}>
									<IconButton
										size="small"
										color="error"
										disabled={isPending}
										onClick={() => {
											if (params.row.isDraft) {
												resetFields();
												return;
											}
											if (params.row.isQueued) {
												handleRemoveQueued(String(params.row.id).replace('queued-', ''));
												return;
											}
											if (params.row.savedId) {
												handleDelete(params.row.savedId);
											}
										}}
									>
										<DeleteIcon fontSize="small" />
									</IconButton>
								</Tooltip>
							),
						},
					]
				: []),
		];
	})();

	return (
		<Card ref={cardRef} elevation={2} sx={{ borderRadius: 2, scrollMarginTop: 80 }}>
			<CardContent sx={{ p: 3 }}>
				<Stack
					direction={{ xs: 'column', sm: 'row' }}
					spacing={1.5}
					sx={{ alignItems: { xs: 'flex-start', sm: 'center' }, justifyContent: 'space-between', mb: 2 }}
				>
					<Stack direction="row" spacing={2} sx={{ alignItems: 'center' }}>
						<BudgetIcon color="primary" />
						<Typography variant="h6" sx={{ fontWeight: 700 }}>
							{t.realBudget.title}
						</Typography>
					</Stack>
					{editable ? (
						<Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
							{sortedQueuedRows.length > 0 ? (
								<Chip
									size="small"
									color="warning"
									variant="outlined"
									label={`${sortedQueuedRows.length} ${t.realBudget.pendingSave}`}
								/>
							) : null}
							<Button
								variant="outlined"
								size="small"
								startIcon={<AddIcon />}
								disabled={isPending || isLoading}
								type="button"
								onClick={() => {
									void handleAdd();
								}}
							>
								{t.common.add}
							</Button>
						</Stack>
					) : null}
				</Stack>
				<Divider sx={{ mb: 3 }} />

				<Box
					sx={{
						display: 'grid',
						gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', lg: 'repeat(5, 1fr)' },
						gap: 1.5,
						mb: 2.5,
					}}
				>
					<SummaryBox
						icon={<BudgetIcon fontSize="small" />}
						label={t.realBudget.initialBudget}
						value={formatMoney(budgetInitial)}
						tone="#ed6c02"
					/>
					<SummaryBox
						icon={<CostIcon fontSize="small" />}
						label={t.realBudget.realCost}
						value={formatMoney(summary.totalCost)}
						tone="#d32f2f"
					/>
					<SummaryBox
						icon={<RevenueIcon fontSize="small" />}
						label={t.realBudget.realRevenue}
						value={formatMoney(summary.totalRevenue)}
						tone="#2e7d32"
					/>
					<SummaryBox
						icon={<ProfitIcon fontSize="small" />}
						label={t.realBudget.globalMargin}
						value={`${formatMoney(summary.profit)} (${formatPercent(summary.margin)})`}
						tone={summary.profit >= 0 ? '#2e7d32' : '#d32f2f'}
					/>
					<SummaryBox
						icon={<BudgetIcon fontSize="small" />}
						label={t.realBudget.budgetGap}
						value={formatMoney(summary.gap)}
						tone={summary.gap >= 0 ? '#0288d1' : '#d32f2f'}
					/>
				</Box>

				{isPending || isLoading ? <LinearProgress sx={{ mb: 2 }} /> : null}

				{editable ? (
					<Stack direction="row" spacing={0.5} sx={{ alignItems: 'center', mb: 2 }}>
						<TextField
							size="small"
							label={t.common.notes}
							value={notes}
							onChange={(event) => setNotes(event.target.value)}
							disabled={isPending || isLoading}
							fullWidth
						/>
						<AiAssistantControl value={notes} onApply={setNotes} context="real_budget" compact />
					</Stack>
				) : null}

				<ThemeProvider theme={getDefaultTheme()}>
					<Box sx={{ width: '100%', height: hasRows ? 430 : 320 }}>
						<ExportableDataGrid<RealBudgetGridRow>
							rows={gridRows}
							columns={columns}
							loading={isLoading}
							pagination
							paginationModel={paginationModel}
							onPaginationModelChange={setPaginationModel}
							pageSizeOptions={[5, 10, 25]}
							localeText={frFR.components.MuiDataGrid.defaultProps.localeText}
							disableRowSelectionOnClick
							showToolbar
							slotProps={{
								toolbar: {
									showQuickFilter: true,
									quickFilterProps: { debounceMs: 500 },
								},
							}}
							getRowHeight={(params) =>
								params.id === 'draft-real-budget-entry' && shouldShowDraftErrors && Object.keys(formik.errors).length
									? 'auto'
									: 64
							}
							slots={{
								noRowsOverlay: () => (
									<Stack sx={{ height: '100%', alignItems: 'center', justifyContent: 'center' }}>
										<Typography color="text.secondary">{t.realBudget.noEntries}</Typography>
									</Stack>
								),
							}}
							sx={{
								border: 'none',
								'& .MuiDataGrid-columnHeaderTitle': { fontWeight: 700 },
								'& .MuiDataGrid-cell': { display: 'flex', alignItems: 'center' },
								'& .MuiDataGrid-cell:focus, & .MuiDataGrid-columnHeader:focus': { outline: 'none' },
								'& .MuiDataGrid-toolbarContainer': { px: 0, pt: 0, pb: 1 },
								'& .MuiDataGrid-row:hover': { cursor: editable ? 'default' : 'inherit' },
							}}
						/>
					</Box>
				</ThemeProvider>
				{shouldShowDraftErrors && (
					<FormValidationErrors errors={formik.errors} labels={t.rawData.fieldLabels.realBudget} />
				)}
			</CardContent>
		</Card>
	);
};

ProjectRealBudgetCard.displayName = 'ProjectRealBudgetCard';

export default ProjectRealBudgetCard;
