import { PdfTranslationDeferredError } from './pdfErrors';
import type { PdfLanguage } from '@/utils/routes';

interface FinancialReportFilenameOptions {
	projectName?: string;
	dateFrom?: string;
	dateTo?: string;
	language: PdfLanguage;
}

const filenameSlug = (value: string): string =>
	value
		.toLocaleLowerCase('fr-FR')
		.replaceAll('œ', 'oe')
		.replaceAll('æ', 'ae')
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '');

export const financialReportFilename = ({
	projectName,
	dateFrom,
	dateTo,
	language,
}: FinancialReportFilenameOptions): string => {
	const scope = projectName ? filenameSlug(projectName) || 'projet' : 'tous-les-projets';
	const period = dateFrom && dateTo ? `-du-${dateFrom}-au-${dateTo}` : '';

	return `rapport-financier-${scope}${period}-${language}.pdf`;
};

export const downloadFileUrl = (url: string): void => {
	const link = document.createElement('a');
	link.href = url;
	link.download = '';
	link.rel = 'noopener';
	link.style.display = 'none';
	document.body.appendChild(link);
	link.click();
	link.remove();
};

interface FetchReportPdfOptions {
	onResponseReady?: () => void;
}

export const fetchReportPdf = async (url: string, options: FetchReportPdfOptions = {}) => {
	const deadline = Date.now() + 45_000;
	let response: Response;
	while (true) {
		response = await fetch(url, {
			credentials: 'same-origin',
			cache: 'no-store',
			signal: AbortSignal.timeout(Math.min(30_000, Math.max(1, deadline - Date.now()))),
		});
		if (response.status !== 409) break;
		const data = await response
			.clone()
			.json()
			.catch(() => ({}));
		const code = data.code ?? data.details?.code ?? data.errors?.code ?? data.data?.code;
		if (code === 'pdf_translation_deferred') throw new PdfTranslationDeferredError();
		if (code !== 'pdf_translation_pending') break;
		if (Date.now() + 2_000 >= deadline) throw new PdfTranslationDeferredError();
		await new Promise((resolve) => setTimeout(resolve, 2000));
	}
	if (!response.ok) {
		let data: unknown;
		if (response.headers.get('content-type')?.includes('application/json')) {
			data = await response.json();
		}
		const downloadError = new Error('Unable to download file.');
		Object.assign(downloadError, { data });
		throw downloadError;
	}

	options.onResponseReady?.();
	const blob = await response.blob();
	const disposition = response.headers.get('content-disposition') ?? '';
	const filename = disposition.match(/filename="?([^";]+)"?/i)?.[1] ?? 'download.pdf';
	return { blob, filename };
};
