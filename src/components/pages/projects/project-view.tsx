'use client';

import { listReturnUrl } from '@/utils/listReturn';
import { runWithCleanup } from '@/utils/runWithCleanup';
import { isValidElement, useState, type FC, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import type { ApiErrorResponseType, ResponseDataInterface, SessionProps } from '@/types/_initTypes';
import { useInitAccessToken } from '@/contexts/InitContext';
import { useDeleteProjectMutation, useGetProjectQuery } from '@/store/services/project';
import Styles from '@/styles/dashboard/dashboard.module.sass';
import NavigationBar from '@/components/layouts/navigationBar/navigationBar';
import {
	Alert,
	Checkbox,
	FormControlLabel,
	Box,
	Button,
	Card,
	CardContent,
	Chip,
	Divider,
	Stack,
	Typography,
	useMediaQuery,
	useTheme,
} from '@mui/material';
import {
	ArrowBack as ArrowBackIcon,
	Assignment as AssignmentIcon,
	AttachMoney as AttachMoneyIcon,
	CalendarToday as CalendarTodayIcon,
	Delete as DeleteIcon,
	Download as DownloadIcon,
	Edit as EditIcon,
	Email as EmailIcon,
	LocationCity as LocationCityIcon,
	Notes as NotesIcon,
	Person as PersonIcon,
	Phone as PhoneIcon,
	PictureAsPdf as PictureAsPdfIcon,
	Schedule as ScheduleIcon,
} from '@mui/icons-material';
import { PROJECTS_EDIT, PROJECTS_LIST, REPORTS_DOWNLOAD, type PdfLanguage } from '@/utils/routes';
import ApiProgress from '@/components/formikElements/apiLoading/apiProgress/apiProgress';
import ApiAlert from '@/components/formikElements/apiLoading/apiAlert/apiAlert';
import ActionModals from '@/components/htmlElements/modals/actionModal/actionModals';
import PdfLanguageModal from '@/components/shared/pdfLanguageModal/pdfLanguageModal';
import { Protected } from '@/components/layouts/protected/protected';
import { extractApiErrorMessage, formatDate } from '@/utils/helpers';
import { showPdfError } from '@/utils/pdfErrors';
import { fetchReportPdf } from '@/utils/fileDownload';
import { usePdfPreview } from '@/providers/pdfPreviewProvider';
import { useLanguage, useToast } from '@/utils/hooks';
import { STATUS_CHIP_COLORS } from '@/utils/rawData';
import ProjectPaymentScheduleCard from '@/components/shared/projectPaymentSchedule/projectPaymentSchedule';
import ProjectEstimateBudget from '@/components/shared/projectEstimateBudget/projectEstimateBudget';
import ProjectRealBudgetCard from '@/components/shared/projectRealBudget/projectRealBudget';
import { ProjectAttachmentsViewSection } from '@/components/shared/entityAttachments/entityAttachments';

interface InfoRowProps {
	icon: ReactNode;
	label: string;
	value: string | number | null | undefined | ReactNode;
}

const InfoRow: FC<InfoRowProps> = ({ icon, label, value }) => {
	const theme = useTheme();
	const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
	const displayValue =
		isValidElement(value) || (value !== null && value !== undefined && value.toString().length > 0) ? value : '-';

	return (
		<Stack
			direction="row"
			spacing={2}
			sx={{
				alignItems: 'flex-start',
				py: 1.5,
				flexWrap: 'wrap',
			}}
		>
			<Box
				sx={{
					color: 'primary.main',
					display: 'flex',
					alignItems: 'center',
					minWidth: 40,
				}}
			>
				{icon}
			</Box>
			<Stack
				direction="row"
				spacing={isMobile ? 0 : 2}
				sx={{
					alignItems: 'center',
					flex: 1,
					flexWrap: 'wrap',
				}}
			>
				<Typography
					sx={{
						fontWeight: 600,
						color: 'text.secondary',
						minWidth: { xs: '100%', sm: 200 },
						wordBreak: 'break-word',
					}}
				>
					{label}
				</Typography>

				<Box sx={{ flex: 1 }}>
					{isValidElement(displayValue) ? (
						displayValue
					) : (
						<Typography sx={{ color: 'text.primary' }}>{displayValue}</Typography>
					)}
				</Box>
			</Stack>
		</Stack>
	);
};

interface Props extends SessionProps {
	id: number;
}

const ProjectViewClient: FC<Props> = ({ session, id }) => {
	const { t } = useLanguage();
	const openPdf = usePdfPreview();
	const router = useRouter();
	const token = useInitAccessToken(session);
	const { data: project, isLoading, error } = useGetProjectQuery({ id }, { skip: !token });
	const axiosError = error ? (error as ResponseDataInterface<ApiErrorResponseType>) : undefined;
	const theme = useTheme();
	const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

	const [deleteProject] = useDeleteProjectMutation();
	const { onSuccess, onError, onInfo } = useToast();
	const [showDeleteModal, setShowDeleteModal] = useState(false);
	const [includeEstimates, setIncludeEstimates] = useState(false);
	const [showLanguageModal, setShowLanguageModal] = useState(false);
	const [isDownloadingReport, setIsDownloadingReport] = useState(false);

	const handleDelete = async () => {
		await runWithCleanup(
			async () => {
				try {
					await deleteProject({ id }).unwrap();
					onSuccess(t.projects.projectDeletedSuccess);
					router.push(listReturnUrl(PROJECTS_LIST));
				} catch (err) {
					onError(extractApiErrorMessage(err, t.projects.projectDeleteError));
				}
			},
			() => {
				setShowDeleteModal(false);
			},
		);
	};

	const deleteModalActions = [
		{
			text: t.common.cancel,
			active: false,
			onClick: () => setShowDeleteModal(false),
			icon: <ArrowBackIcon />,
			color: '#6B6B6B',
		},
		{
			text: t.common.delete,
			active: true,
			onClick: handleDelete,
			icon: <DeleteIcon />,
			color: '#D32F2F',
		},
	];

	const handleDownloadReport = async (language: PdfLanguage) => {
		if (!project || !token) return;
		setShowLanguageModal(false);
		setIsDownloadingReport(true);
		await runWithCleanup(
			async () => {
				try {
					const { blob, filename } = await fetchReportPdf(
						REPORTS_DOWNLOAD(language, {
							projectId: id,
							projectName: project.nom,
							...(includeEstimates ? { includeEstimates: true } : {}),
						}),
					);
					openPdf(blob, filename);
				} catch (err) {
					showPdfError(
						err,
						onError,
						onInfo,
						t.pdf.translationPending,
						extractApiErrorMessage(err, t.projects.reportDownloadError),
					);
				}
			},
			() => {
				setIsDownloadingReport(false);
			},
		);
	};

	const statusColor = STATUS_CHIP_COLORS[project?.status ?? ''] ?? 'default';

	return (
		<Stack
			direction="column"
			spacing={2}
			className={Styles.flexRootStack}
			sx={{
				mt: '32px',
			}}
		>
			<NavigationBar title={t.projects.projectDetails}>
				<Protected permission="can_view">
					<Stack spacing={3} sx={{ p: { xs: 2, md: 3 }, mt: 2 }}>
						<Stack
							direction={isMobile ? 'column' : 'row'}
							spacing={2}
							sx={{
								justifyContent: 'space-between',
								alignItems: isMobile ? 'stretch' : 'center',
							}}
						>
							<Button
								variant="outlined"
								startIcon={<ArrowBackIcon />}
								onClick={() => router.push(listReturnUrl(PROJECTS_LIST))}
								sx={{ width: isMobile ? '100%' : 'auto' }}
							>
								{t.projects.projectsList}
							</Button>
							{!isLoading && !error && project && (
								<Stack
									direction="row"
									sx={{
										gap: 1,
										flexWrap: 'wrap',
									}}
								>
									<Protected permission="can_edit">
										<Button
											variant="outlined"
											size="small"
											startIcon={<EditIcon />}
											onClick={() => router.push(PROJECTS_EDIT(id))}
										>
											{t.common.edit}
										</Button>
									</Protected>

									<Protected permission="can_delete">
										<Button
											variant="outlined"
											color="error"
											size="small"
											startIcon={<DeleteIcon />}
											onClick={() => setShowDeleteModal(true)}
										>
											{t.common.delete}
										</Button>
									</Protected>
								</Stack>
							)}
						</Stack>

						{isLoading ? (
							<ApiProgress backdropColor="#FFFFFF" circularColor="#0D070B" />
						) : (axiosError?.status as number) > 400 ? (
							<ApiAlert
								errorDetails={axiosError?.data.details}
								cssStyle={{
									position: 'absolute',
									top: '50%',
									left: '50%',
									transform: 'translate(-50%, -50%)',
								}}
							/>
						) : !project ? (
							<Alert severity="warning">{t.projects.projectNotFound}</Alert>
						) : (
							<Stack spacing={3}>
								{/* Identification */}
								<Card elevation={2} sx={{ borderRadius: 2 }}>
									<CardContent sx={{ p: 3 }}>
										<Stack
											direction="row"
											spacing={3}
											sx={{
												alignItems: 'center',
												mb: 2,
											}}
										>
											<AssignmentIcon color="primary" />
											<Typography
												variant="h6"
												sx={{
													fontWeight: 700,
												}}
											>
												{project.nom}
											</Typography>
										</Stack>
										<Divider sx={{ mb: { xs: 1.5, md: 2 } }} />
										<Stack spacing={0}>
											<InfoRow
												icon={<AssignmentIcon />}
												label={t.common.status}
												value={<Chip label={project.status} size="small" color={statusColor} variant="outlined" />}
											/>
											<Divider />
											<InfoRow
												icon={<AttachMoneyIcon />}
												label={t.projects.budget}
												value={
													<Typography
														color="primary"
														sx={{
															fontWeight: 600,
														}}
													>
														{Number(project.budget_total).toLocaleString('fr-MA')} MAD
													</Typography>
												}
											/>
											<Divider />
											<InfoRow
												icon={<CalendarTodayIcon />}
												label={t.projects.dateDebut}
												value={formatDate(project.date_debut)}
											/>
											<Divider />
											<InfoRow
												icon={<CalendarTodayIcon />}
												label={t.projects.dateFin}
												value={formatDate(project.date_fin)}
											/>
											<Divider />
											<InfoRow
												icon={<ScheduleIcon />}
												label={t.projects.daysRemaining}
												value={project.jours_restants}
											/>
											<Divider />
											<InfoRow icon={<PersonIcon />} label={t.projects.projectManager} value={project.chef_de_projet} />
										</Stack>
									</CardContent>
								</Card>

								{/* Financial Info */}
								<Card elevation={2} sx={{ borderRadius: 2 }}>
									<CardContent sx={{ p: 3 }}>
										<Stack
											direction="row"
											spacing={2}
											sx={{
												alignItems: 'center',
												mb: 2,
											}}
										>
											<AttachMoneyIcon color="primary" />
											<Typography
												variant="h6"
												sx={{
													fontWeight: 700,
												}}
											>
												{t.projects.financialInfo}
											</Typography>
										</Stack>
										<Divider sx={{ mb: { xs: 1.5, md: 2 } }} />
										<Stack spacing={0}>
											<InfoRow
												icon={<AttachMoneyIcon />}
												label={t.projects.totalRevenue}
												value={`${Number(project.revenue_total).toLocaleString('fr-MA')} MAD`}
											/>
											<Divider />
											<InfoRow
												icon={<AttachMoneyIcon />}
												label={t.projects.totalExpenses}
												value={`${Number(project.depenses_totales).toLocaleString('fr-MA')} MAD`}
											/>
											<Divider />
											<InfoRow
												icon={<AttachMoneyIcon />}
												label={t.projects.profit}
												value={`${Number(project.benefice).toLocaleString('fr-MA')} MAD`}
											/>
											<Divider />
											<InfoRow icon={<AttachMoneyIcon />} label={t.projects.margin} value={`${project.marge}%`} />
										</Stack>
									</CardContent>
								</Card>

								{/* Client Info */}
								<Card elevation={2} sx={{ borderRadius: 2 }}>
									<CardContent sx={{ p: 3 }}>
										<Stack
											direction="row"
											spacing={2}
											sx={{
												alignItems: 'center',
												mb: 2,
											}}
										>
											<PersonIcon color="primary" />
											<Typography
												variant="h6"
												sx={{
													fontWeight: 700,
												}}
											>
												{t.projects.clientInfo}
											</Typography>
										</Stack>
										<Divider sx={{ mb: { xs: 1.5, md: 2 } }} />
										<Stack spacing={0}>
											<InfoRow icon={<PersonIcon />} label={t.projects.clientName} value={project.nom_client} />
											<Divider />
											<InfoRow icon={<PhoneIcon />} label={t.projects.clientPhone} value={project.telephone_client} />
											<Divider />
											<InfoRow icon={<EmailIcon />} label={t.projects.clientEmail} value={project.email_client} />
											<Divider />
											<InfoRow
												icon={<LocationCityIcon />}
												label={t.common.city}
												value={project.ville_client || project.client_city}
											/>
											<Divider />
											<InfoRow icon={<PersonIcon />} label={t.projects.clientAddress} value={project.client_address} />
										</Stack>
									</CardContent>
								</Card>

								<Protected permission="can_print">
									<Card elevation={2} sx={{ borderRadius: 2 }}>
										<CardContent sx={{ p: 3 }}>
											<Stack
												direction={{ xs: 'column', sm: 'row' }}
												spacing={2}
												sx={{ justifyContent: 'space-between', alignItems: { xs: 'flex-start', sm: 'center' }, mb: 2 }}
											>
												<Stack direction="row" spacing={2} sx={{ alignItems: 'center' }}>
													<PictureAsPdfIcon color="primary" />
													<Typography variant="h6" sx={{ fontWeight: 700 }}>
														{t.projects.downloadReport}
													</Typography>
												</Stack>
												<Button
													variant="outlined"
													size="small"
													startIcon={<DownloadIcon />}
													disabled={isDownloadingReport}
													onClick={() => setShowLanguageModal(true)}
												>
													{t.common.download}
												</Button>
											</Stack>
											<Divider sx={{ mb: 3 }} />
											<FormControlLabel
												sx={{ m: 0, gap: 1, alignItems: 'flex-start' }}
												control={
													<Checkbox
														checked={includeEstimates}
														onChange={(event) => setIncludeEstimates(event.target.checked)}
														sx={{ p: 0.5 }}
													/>
												}
												label={
													<Stack spacing={0.5}>
														<Typography sx={{ fontWeight: 600 }}>{t.quotes.reportOption}</Typography>
														<Typography variant="body2" color="text.secondary">
															{t.quotes.reportHelp}
														</Typography>
													</Stack>
												}
											/>
										</CardContent>
									</Card>
								</Protected>
								<ProjectEstimateBudget projectId={id} />
								<ProjectPaymentScheduleCard projectId={id} />

								<ProjectRealBudgetCard projectId={id} budgetInitial={project.budget_total} />

								<ProjectAttachmentsViewSection id={id} />

								{/* Notes & Details */}
								<Card elevation={2} sx={{ borderRadius: 2 }}>
									<CardContent sx={{ p: 3 }}>
										<Stack
											direction="row"
											spacing={2}
											sx={{
												alignItems: 'center',
												mb: 2,
											}}
										>
											<NotesIcon color="primary" />
											<Typography
												variant="h6"
												sx={{
													fontWeight: 700,
												}}
											>
												{t.projects.projectDetails}
											</Typography>
										</Stack>
										<Divider sx={{ mb: { xs: 1.5, md: 2 } }} />
										<Stack spacing={0}>
											<InfoRow icon={<NotesIcon />} label={t.common.description} value={project.description} />
											<Divider />
											<InfoRow icon={<NotesIcon />} label={t.common.notes} value={project.notes} />
											<Divider />
											<InfoRow
												icon={<PersonIcon />}
												label={t.common.createdBy}
												value={project.created_by_user_name ?? '—'}
											/>
										</Stack>
									</CardContent>
								</Card>
							</Stack>
						)}
					</Stack>
				</Protected>
			</NavigationBar>
			{showDeleteModal && (
				<ActionModals
					title={t.projects.deleteProject}
					body={t.projects.deleteProjectConfirm}
					actions={deleteModalActions}
					titleIcon={<DeleteIcon />}
					titleIconColor="#D32F2F"
				/>
			)}
			{showLanguageModal && (
				<PdfLanguageModal onSelectLanguage={handleDownloadReport} onClose={() => setShowLanguageModal(false)} />
			)}
		</Stack>
	);
};

export default ProjectViewClient;
