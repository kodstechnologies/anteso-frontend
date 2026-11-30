// GenerateReport-CTScan.tsx
import React, { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import AuthorizedSignatorySelect from "../../AuthorizedSignatorySelect";
import { Disclosure } from "@headlessui/react";
import { ChevronDownIcon } from "@heroicons/react/24/outline";
import { saveReportHeaderForCBCT, getReportHeaderForCBCT, getAccuracyOfOperatingPotentialByServiceIdForCBCT, getAccuracyOfIrradiationTimeByServiceIdForCBCT, getLinearityOfMaLoadingByServiceIdForCBCT, getConsistencyOfRadiationOutputByServiceIdForCBCT, getRadiationLeakageLevelByServiceIdForCBCT, getRadiationProtectionSurveyByServiceIdForCBCT, proxyFile,
  saveTimerPreference,
    saveReportPdfForCBCT } from "../../../../../../api";
import { getDetails, getTools, getAssignedToolsForEngineerByMachine } from "../../../../../../api";
import * as XLSX from 'xlsx';
import { createCBCTUploadableExcel } from './exportCBCTToExcel';
import { isExcelFileUrl, resolvePrefillSpreadsheetUrls } from '../../../../../../utils/spreadsheetFile';
import { TestExportRegistryProvider, useTestExportRegistry } from "../shared/TestExportRegistry";
import { coerceMasRangeLabel, sheetRowsFromWorksheet } from "../shared/parseRadiographyStyleTableFormat";

import { useReportPdfSaveOnHeader } from "../shared/useReportPdfSaveOnHeader";
import ReportPdfCaptureHost from "../shared/ReportPdfCaptureHost";
import ViewServiceReportCBCT from "./ViewServiceReport";
import Standards from "../../Standards";
import Notes from "../../Notes";

// Test Components
import AccuracyOfIrradiationTime from "./AccuracyOfIrradiationTime";
import AccuracyOfOperatingPotential from "./AccuracyOfOperatingPotential";
import LinearityOfmALoading from "./LinearityOfmALoading";
import ConsistencyOfRadiationOutput from "./ConsistencyOfRadiationOutput";
import RadiationLeakageLevel from "./RadiationLeakageLevel";
import EquipmentSetting from "./EquipmentSetting";
import LinearityOfMasLoading from "./LinearityOfmAsLoadingStation"
import DetailsOfRadiationProtection from "./DetailsOfRadiationProtectionSurvey";
interface Standard {
    slNumber: string;
    nomenclature: string;
    make: string;
    model: string;
    SrNo: string;
    range: string;
    certificate: string | null;
    calibrationCertificateNo: string;
    calibrationValidTill: string;
    uncertainity: string;
}

interface DetailsResponse {
    hospitalName: string;
    hospitalAddress: string;
    srfNumber: string;
    machineType: string;
    machineModel: string;
    serialNumber: string;
    engineerAssigned: { name: string };
    qaTests: Array<{ createdAt: string; qaTestReportNumber: string }>;
}

const isToolUnexpired = (validTillRaw: string): boolean => {
    if (!validTillRaw) return false;
    const parsed = new Date(validTillRaw);
    if (Number.isNaN(parsed.getTime())) return false;
    const today = new Date();
    const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const validTillDate = new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
    return validTillDate >= todayStart;
};

const mapHeaderTools = (raw: any[]): Standard[] =>
    (raw || []).map((tool: any, index: number) => ({
        slNumber: String(tool?.slNumber || index + 1),
        nomenclature: tool?.nomenclature || "",
        make: tool?.make || tool?.manufacturer || "",
        model: tool?.model || "",
        SrNo: tool?.SrNo || tool?.srNo || "",
        range: tool?.range || "",
        certificate: tool?.certificate || tool?.tool || null,
        calibrationCertificateNo: tool?.calibrationCertificateNo || "",
        calibrationValidTill: (tool?.calibrationValidTill || "").split("T")[0],
        uncertainity: tool?.uncertainity || "",
    }));

const toolMatchesMachine = (tool: any, machineType: string): boolean => {
    const machines = tool?.applicableMachines;
    if (!Array.isArray(machines) || machines.length === 0) return false;
    const mt = String(machineType || "").trim().toLowerCase();
    return machines.some((m: any) => String(m).trim().toLowerCase() === mt);
};

const mapAssignedTools = (assignedTools: any[]): Standard[] =>
    (assignedTools || [])
        .map((t: any) => ({
            nomenclature: t.nomenclature,
            make: t.manufacturer || t.make,
            model: t.model,
            SrNo: t.SrNo,
            range: t.range,
            certificate: t.certificate || null,
            calibrationCertificateNo: t.calibrationCertificateNo,
            calibrationValidTill: (t.calibrationValidTill || "").split("T")[0],
            uncertainity: "",
        }))
        .filter((t) => isToolUnexpired(t.calibrationValidTill))
        .map((t, i) => ({
            ...t,
            slNumber: String(i + 1),
        }));

const mergeToolStandards = (primary: Standard[], secondary: Standard[]): Standard[] => {
    const seen = new Set<string>();
    const merged: Standard[] = [];
    const addUnique = (tool: Standard) => {
        const key = [
            String(tool.nomenclature || "").toLowerCase().trim(),
            String(tool.make || "").toLowerCase().trim(),
            String(tool.model || "").toLowerCase().trim(),
            String(tool.SrNo || "").toLowerCase().trim(),
            String(tool.calibrationCertificateNo || "").toLowerCase().trim(),
        ].join("|");
        if (!seen.has(key)) {
            seen.add(key);
            merged.push(tool);
        }
    };
    primary.forEach(addUnique);
    secondary.forEach(addUnique);
    return merged.map((tool, idx) => ({ ...tool, slNumber: String(idx + 1) }));
};

const DentalConeBeamCTContent: React.FC<{ serviceId: string; qaTestDate?: string | null; csvFileUrl?: string | null; csvFileUrls?: string[] }> = ({ serviceId, qaTestDate, csvFileUrl, csvFileUrls }) => {
    const navigate = useNavigate();
    const exportRegistry = useTestExportRegistry();

    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
  const pdfSave = useReportPdfSaveOnHeader();
    const [saveSuccess, setSaveSuccess] = useState(false);
    const [saveError, setSaveError] = useState<string | null>(null);

    const [details, setDetails] = useState<DetailsResponse | null>(null);
    const [tools, setTools] = useState<Standard[]>([]);
    const machineInfoRef = useRef<{ machineType: string; engineerId: string } | null>(null);
    const [showTimerModal, setShowTimerModal] = useState(false); // Don't show by default
    const [hasTimer, setHasTimer] = useState<boolean | null>(null); // null = not answered
    const [awaitingExcelConfig, setAwaitingExcelConfig] = useState(Boolean(csvFileUrl || csvFileUrls?.length));
    const [savedTestIds, setSavedTestIds] = useState<{
        AccuracyOfIrradiationTimeCBCT?: string;
        AccuracyOfOperatingPotentialCBCT?: string;
        OutputConsistencyForCBCT?: string;
        LinearityOfMaLoadingCBCT?: string;
        RadiationLeakageTestCBCT?: string;
        RadiationProtectionSurveyCBCT?: string;
    }>({});
    const [csvData, setCsvData] = useState<any>(null);
    const [isExporting, setIsExporting] = useState(false);
    const [formData, setFormData] = useState({
        customerName: "",
        address: "",
        srfNumber: "",
        srfDate: "",
        reportULRNumber: "",
        testReportNumber: "",
        issueDate: "",
        nomenclature: "",
        make: "",
        model: "",
        slNumber: "",
        condition: "OK",
        testingProcedureNumber: "",
        pages: "",
        testDate: "",
        testDueDate: "",
        location: "At site",
        temperature: "",
        humidity: "",
        engineerNameRPId: "",
    rpId: "",
        authorizedSignatory: "",
        category: "",
    });
    const [minIssueDate, setMinIssueDate] = useState(""); // QA test submitted date; issue date must be >= this
    const defaultNotes = [
        "The Test Report relates only to the above item only.",
        "Publication or reproduction of this Certificate in any form other than by complete set of the whole report & in the language written, is not permitted without the written consent of ABPL.",
        "Corrections/erasing invalidates the Test Report.",
        "Referred standard for Testing: AERB Test Protocol 2016 - AERB/RF-MED/SC-3 (Rev. 2) Quality Assurance Formats.",
        "Any error in this Report should be brought to our knowledge within 30 days from the date of this report.",
        "Results reported are valid at the time of and under the stated conditions of measurements.",
        "Name, Address & Contact detail is provided by Customer.",
    ];
    const [notes, setNotes] = useState<string[]>(defaultNotes);

    const parseHorizontalData = (rows: any[][]): any[] => {
        const data: any[] = [];
        let currentTestName = '';
        let headers: string[] = [];
        let sectionDynamicMeasCols: number[] = [];
        let isReadingTest = false;

        const testMarkerToInternalName: { [key: string]: string } = {
            'LINEARITY OF mAs LOADING': 'linearityOfMasLoading',
            'LINEARITY OF mA LOADING': 'linearityOfMaLoading',
            'ACCURACY OF OPERATING POTENTIAL': 'accuracyOfOperatingPotential',
            'ACCURACY OF IRRADIATION TIME': 'accuracyOfIrradiationTime',
            'TOTAL FILTRATION': 'accuracyOfOperatingPotential',
            'CONSISTENCY OF RADIATION OUTPUT': 'consistencyOfRadiationOutput',
            'RADIATION LEAKAGE LEVEL FROM X-RAY TUBE HOUSE': 'radiationLeakageLevel',
            'RADIATION PROTECTION SURVEY REPORT': 'radiationProtectionSurvey'
        };

        const headerMap: { [test: string]: { [header: string]: string } } = {
            'accuracyOfOperatingPotential': {
                'Applied kVp': 'Applied_kVp', 'applied kvp': 'Applied_kVp', 'Applied KVp': 'Applied_kVp',
                'Average kVp': 'Average_kVp', 'average kvp': 'Average_kVp', 'Average KVp': 'Average_kVp',
                'Remarks': 'Remarks', 'remarks': 'Remarks',
                'mA 1': 'Measured_0', 'mA 2': 'Measured_1', 'mA 3': 'Measured_2', 'mA 4': 'Measured_3', 'mA 5': 'Measured_4',
                'ma 1': 'Measured_0', 'ma 2': 'Measured_1', 'ma 3': 'Measured_2', 'ma 4': 'Measured_3', 'ma 5': 'Measured_4',
                'Parameter': 'Parameter', 'parameter': 'Parameter',
                'Measured (mm Al)': 'Measured', 'measured (mm al)': 'Measured',
                'Required (mm Al)': 'Required', 'required (mm al)': 'Required',
                'At kVp': 'atKvp', 'at kvp': 'atKvp', 'at kVp': 'atKvp',
                'kV': 'kV', 'kv': 'kV', 'KV': 'kV',
                'kVp': 'kV', 'kvp': 'kV', 'KVp': 'kV', 'KVP': 'kV',
                'mA': 'mA', 'ma': 'mA', 'MA': 'mA',
                'FCD': 'FCD', 'fcd': 'FCD', 'FDD': 'FCD', 'fdd': 'FCD', 'FFD': 'FFD', 'ffd': 'FFD',
                'Tolerance Sign': 'Tolerance_Sign', 'tolerance sign': 'Tolerance_Sign',
                'Tolerance Value (kVp)': 'Tolerance_Value', 'Tolerance Value': 'Tolerance_Value',
                'tolerance value (kvp)': 'Tolerance_Value', 'tolerance value': 'Tolerance_Value',
                'Tolerance': 'Tolerance_Value', 'tolerance': 'Tolerance_Value',
            },
            'accuracyOfIrradiationTime': {
                'Set Time (mSec)': 'Set_Time', 'set time (msec)': 'Set_Time',
                'Set Time (ms)': 'Set_Time', 'set time (ms)': 'Set_Time',
                'Measured Time (mSec)': 'Measured_Time', 'measured time (msec)': 'Measured_Time',
                'Measured Time 1 (ms)': 'Measured_Time', 'measured time 1 (ms)': 'Measured_Time',
                '% Error': 'Error', '% error': 'Error',
                'Tolerance': 'Tolerance_Value', 'Tolerance Value': 'Tolerance_Value', 'Tolerance Value (%)': 'Tolerance_Value', 'Tolerance_Value': 'Tolerance_Value',
                'Tolerance Operator': 'Tolerance_Operator', 'Tolerance_Operator': 'Tolerance_Operator',
                'kV': 'kV', 'kv': 'kV', 'KV': 'kV',
                'kVp': 'kV', 'kvp': 'kV', 'KVp': 'kV', 'KVP': 'kV',
                'mA': 'mA', 'ma': 'mA', 'MA': 'mA',
                'FCD': 'FCD', 'fcd': 'FCD', 'FDD': 'FCD', 'fdd': 'FCD', 'FDD (cm)': 'FCD', 'fdd (cm)': 'FCD', 'FFD': 'FCD', 'ffd': 'FCD'
            },
            'linearityOfMaLoading': {
                'mA Station': 'mA_Station', 'ma station': 'mA_Station', 'MA Station': 'mA_Station',
                'mA Applied': 'mA_Station', 'ma applied': 'mA_Station', 'MA Applied': 'mA_Station',
                'Average': 'Average', 'average': 'Average',
                'mR/mAs': 'mR_mAs', 'mr/mas': 'mR_mAs', 'mR/mAs ': 'mR_mAs',
                'Measured mR 1': 'Measured_0', 'Measured mR 2': 'Measured_1', 'Measured mR 3': 'Measured_2', 'Measured mR 4': 'Measured_3', 'Measured mR 5': 'Measured_4',
                'measured mr 1': 'Measured_0', 'measured mr 2': 'Measured_1', 'measured mr 3': 'Measured_2', 'measured mr 4': 'Measured_3', 'measured mr 5': 'Measured_4',
                'Measured Output 1': 'Measured_0', 'Measured Output 2': 'Measured_1', 'Measured Output 3': 'Measured_2', 'Measured Output 4': 'Measured_3', 'Measured Output 5': 'Measured_4',
                'measured output 1': 'Measured_0', 'measured output 2': 'Measured_1', 'measured output 3': 'Measured_2', 'measured output 4': 'Measured_3', 'measured output 5': 'Measured_4',
                'Meas 1': 'Measured_0', 'Meas 2': 'Measured_1', 'Meas 3': 'Measured_2', 'Meas 4': 'Measured_3', 'Meas 5': 'Measured_4',
                'meas 1': 'Measured_0', 'meas 2': 'Measured_1', 'meas 3': 'Measured_2', 'meas 4': 'Measured_3', 'meas 5': 'Measured_4',
                'kV': 'kV', 'kv': 'kV', 'KV': 'kV',
                'kVp': 'kV', 'kvp': 'kV', 'KVp': 'kV', 'KVP': 'kV',
                'mA': 'mA', 'ma': 'mA', 'MA': 'mA',
                'time': 'time', 'Time': 'time', 'Time (s)': 'time', 'time (s)': 'time', 'Timer': 'time', 'timer': 'time',
                'FCD': 'FCD', 'fcd': 'FCD', 'FDD': 'FCD', 'fdd': 'FCD', 'FDD (cm)': 'FCD', 'fdd (cm)': 'FCD', 'FFD': 'FCD', 'ffd': 'FCD',
                'Tolerance Operator': 'Tolerance_Operator', 'tolerance operator': 'Tolerance_Operator',
                'Tol Operator': 'Tolerance_Operator', 'tol operator': 'Tolerance_Operator',
                'Tolerance Sign': 'Tolerance_Operator', 'tolerance sign': 'Tolerance_Operator',
                'Tolerance Value (CoL)': 'Tolerance', 'Tolerance Value': 'Tolerance',
                'tolerance value (col)': 'Tolerance', 'Tol Value': 'Tolerance', 'Tolerance': 'Tolerance',
            },
            'linearityOfMasLoading': {
                'mAs Range': 'mAs_Range', 'mas range': 'mAs_Range',
                'Average': 'Average', 'average': 'Average',
                'mR/mAs': 'mR_mAs', 'mr/mas': 'mR_mAs',
                'Measured mR 1': 'Measured_0', 'Measured mR 2': 'Measured_1', 'Measured mR 3': 'Measured_2', 'Measured mR 4': 'Measured_3', 'Measured mR 5': 'Measured_4',
                'measured mr 1': 'Measured_0', 'measured mr 2': 'Measured_1', 'measured mr 3': 'Measured_2', 'measured mr 4': 'Measured_3', 'measured mr 5': 'Measured_4',
                'Measured Output 1': 'Measured_0', 'Measured Output 2': 'Measured_1', 'Measured Output 3': 'Measured_2', 'Measured Output 4': 'Measured_3', 'Measured Output 5': 'Measured_4',
                'measured output 1': 'Measured_0', 'measured output 2': 'Measured_1', 'measured output 3': 'Measured_2', 'measured output 4': 'Measured_3', 'measured output 5': 'Measured_4',
                'Meas 1': 'Measured_0', 'Meas 2': 'Measured_1', 'Meas 3': 'Measured_2', 'Meas 4': 'Measured_3', 'Meas 5': 'Measured_4',
                'meas 1': 'Measured_0', 'meas 2': 'Measured_1', 'meas 3': 'Measured_2', 'meas 4': 'Measured_3', 'meas 5': 'Measured_4',
                'kV': 'kV', 'kv': 'kV', 'KV': 'kV',
                'kVp': 'kV', 'kvp': 'kV', 'KVp': 'kV', 'KVP': 'kV',
                'mA': 'mA', 'ma': 'mA', 'MA': 'mA',
                'FCD': 'FCD', 'fcd': 'FCD', 'FDD': 'FCD', 'fdd': 'FCD', 'FDD (cm)': 'FCD', 'fdd (cm)': 'FCD', 'FFD': 'FCD', 'ffd': 'FCD',
                'Tolerance Operator': 'Tolerance_Operator', 'tolerance operator': 'Tolerance_Operator',
                'Tol Operator': 'Tolerance_Operator', 'tol operator': 'Tolerance_Operator',
                'Tolerance Sign': 'Tolerance_Operator', 'tolerance sign': 'Tolerance_Operator',
                'Tolerance Value (CoL)': 'Tolerance', 'Tolerance Value': 'Tolerance',
                'tolerance value (col)': 'Tolerance', 'Tol Value': 'Tolerance', 'Tolerance': 'Tolerance',
            },
            'consistencyOfRadiationOutput': {
                'kVp': 'kVp', 'kvp': 'kVp', 'Kvp': 'kVp',
                'mAs': 'mAs', 'mas': 'mAs',
                'Mean': 'Mean', 'mean': 'Mean', 'Average': 'Mean', 'average': 'Mean',
                'CoV': 'CoV', 'cov': 'CoV', 'COV': 'CoV',
                'Remarks': 'Remarks', 'remarks': 'Remarks', 'Remark': 'Remarks', 'remark': 'Remarks',
                'Meas 1': 'Measured_0', 'Meas 2': 'Measured_1', 'Meas 3': 'Measured_2', 'Meas 4': 'Measured_3', 'Meas 5': 'Measured_4',
                'meas 1': 'Measured_0', 'meas 2': 'Measured_1', 'meas 3': 'Measured_2', 'meas 4': 'Measured_3', 'meas 5': 'Measured_4',
                'Output 1': 'Measured_0', 'Output 2': 'Measured_1', 'Output 3': 'Measured_2', 'Output 4': 'Measured_3', 'Output 5': 'Measured_4',
                'output 1': 'Measured_0', 'output 2': 'Measured_1', 'output 3': 'Measured_2', 'output 4': 'Measured_3', 'output 5': 'Measured_4',
                'FFD': 'FFD', 'ffd': 'FFD', 'FDD (cm)': 'FFD', 'fdd (cm)': 'FFD',
                'FCD': 'FFD', 'fcd': 'FFD', 'FDD': 'FFD', 'fdd': 'FFD',
                'Tolerance Operator': 'Tolerance_Operator', 'tolerance operator': 'Tolerance_Operator',
                'Tol Operator': 'Tolerance_Operator', 'tol operator': 'Tolerance_Operator',
                'Tolerance Value (CoV)': 'Tolerance_Value', 'Tolerance Value': 'Tolerance_Value',
                'tolerance value (cov)': 'Tolerance_Value', 'tolerance value': 'Tolerance_Value',
                'Tol Value': 'Tolerance_Value', 'tol value': 'Tolerance_Value',
                'Tolerance': 'Tolerance_Value', 'tolerance': 'Tolerance_Value',
            },
            'radiationLeakageLevel': {
                'Location': 'Table2_Area', 'location': 'Table2_Area',
                'Left': 'Table2_Left', 'left': 'Table2_Left',
                'Right': 'Table2_Right', 'right': 'Table2_Right',
                'Top': 'Table2_Top', 'top': 'Table2_Top',
                'Up': 'Table2_Up', 'up': 'Table2_Up',
                'Down': 'Table2_Down', 'down': 'Table2_Down',
                'Front': 'Table2_Front', 'front': 'Table2_Front',
                'Back': 'Table2_Back', 'back': 'Table2_Back',
                'Max Leakage': 'Table2_Max', 'max leakage': 'Table2_Max', 'Max': 'Table2_Max', 'max': 'Table2_Max',
                'Unit': 'Table2_Unit', 'unit': 'Table2_Unit',
                'Remark': 'Table2_Remark', 'remark': 'Table2_Remark', 'Remarks': 'Table2_Remark', 'remarks': 'Table2_Remark',
                'kV': 'kV', 'kv': 'kV', 'KV': 'kV',
                'kVp': 'kV', 'kvp': 'kV', 'KVp': 'kV', 'KVP': 'kV',
                'mA': 'mA', 'ma': 'mA', 'MA': 'mA',
                'FFD': 'FFD', 'ffd': 'FFD', 'FDD': 'FFD', 'fdd': 'FFD',
                'Time': 'Time', 'time': 'Time',
                // Workload + tolerance fields (consumed by the component)
                'Workload': 'Workload', 'workload': 'Workload',
                'Workload Unit': 'WorkloadUnit', 'workload unit': 'WorkloadUnit', 'WorkloadUnit': 'WorkloadUnit', 'workloadunit': 'WorkloadUnit',
                'Tolerance': 'ToleranceValue', 'tolerance': 'ToleranceValue', 'Tolerance Value': 'ToleranceValue', 'tolerance value': 'ToleranceValue',
                'Tolerance Operator': 'ToleranceOperator', 'tolerance operator': 'ToleranceOperator', 'Tol Operator': 'ToleranceOperator',
                'Tolerance Time': 'ToleranceTime', 'tolerance time': 'ToleranceTime'
            },
            'radiationProtectionSurvey': {
                'LOCATION': 'Location', 'location': 'Location', 'Location': 'Location',
                'MAX. RADIATION LEVEL (MR/HR)': 'mR_hr', 'max. radiation level (mr/hr)': 'mR_hr',
                'MR/WEEK': 'mR_week', 'mr/week': 'mR_week',
                'STATUS': 'Status', 'status': 'Status',
                'RESULT': 'Result', 'result': 'Result',
                'LOCATION ': 'Location', 'MAX. RADIATION LEVEL (mR/hr)': 'mR_hr',
                'Category': 'Category', 'category': 'Category',
                // Settings row labels (Survey Date intentionally omitted — never imported from Excel)
                'Applied Current (mA)': 'mA', 'APPLIED CURRENT (MA)': 'mA',
                'Applied Voltage (kV)': 'kV', 'APPLIED VOLTAGE (KV)': 'kV',
                'Exposure Time (s)': 'Time', 'EXPOSURE TIME (S)': 'Time',
                'Workload (mA.min/week)': 'Workload', 'WORKLOAD (MA.MIN/WEEK)': 'Workload',
                'mA': 'mA', 'ma': 'mA', 'MA': 'mA',
                'kV': 'kV', 'kv': 'kV', 'KV': 'kV',
                'kVp': 'kV', 'kvp': 'kV', 'KVp': 'kV', 'KVP': 'kV',
                'Time': 'Time', 'time': 'Time',
                'Workload': 'Workload', 'workload': 'Workload'
            }
        };

        const sectionRowCounter: { [key: string]: number } = {};
        const testsWithMeasLabelMeta = new Set([
            'accuracyOfOperatingPotential',
            'linearityOfMaLoading',
            'linearityOfMasLoading',
            'consistencyOfRadiationOutput',
        ]);
        const dynamicMeasFieldPrefixByTest: Record<string, string> = {
            accuracyOfOperatingPotential: 'Measured_',
            linearityOfMaLoading: 'Measured_',
            linearityOfMasLoading: 'Measured_',
            consistencyOfRadiationOutput: 'Measured_',
        };
        const fixedHeadersByTest: Record<string, Set<string>> = {
            accuracyOfOperatingPotential: new Set([
                'Applied kVp', 'applied kvp', 'Applied KVp',
                'Average kVp', 'average kvp', 'Average KVp',
                'Remarks', 'remarks',
                'mA 1', 'mA 2', 'mA 3', 'mA 4', 'mA 5',
                'ma 1', 'ma 2', 'ma 3', 'ma 4', 'ma 5',
                'Parameter', 'parameter',
                'Measured (mm Al)', 'measured (mm al)',
                'Required (mm Al)', 'required (mm al)',
                'At kVp', 'at kvp', 'at kVp',
                'kV', 'kv', 'KV', 'kVp', 'kvp', 'KVp', 'KVP',
                'mA', 'ma', 'MA',
                'FCD', 'fcd', 'FDD', 'fdd', 'FFD', 'ffd',
                'Tolerance Sign', 'tolerance sign',
                'Tolerance Value (kVp)', 'Tolerance Value', 'tolerance value (kvp)', 'tolerance value',
                'Tolerance', 'tolerance',
            ]),
            linearityOfMaLoading: new Set([
                'mA Station', 'ma station', 'MA Station',
                'mA Applied', 'ma applied', 'MA Applied',
                'Average', 'average',
                'mR/mAs', 'mr/mas', 'mR/mAs ',
                'Measured mR 1', 'Measured mR 2', 'Measured mR 3', 'Measured mR 4', 'Measured mR 5',
                'measured mr 1', 'measured mr 2', 'measured mr 3', 'measured mr 4', 'measured mr 5',
                'Measured Output 1', 'Measured Output 2', 'Measured Output 3', 'Measured Output 4', 'Measured Output 5',
                'measured output 1', 'measured output 2', 'measured output 3', 'measured output 4', 'measured output 5',
                'Meas 1', 'Meas 2', 'Meas 3', 'Meas 4', 'Meas 5',
                'meas 1', 'meas 2', 'meas 3', 'meas 4', 'meas 5',
                'kV', 'kv', 'KV', 'kVp', 'kvp', 'KVp', 'KVP',
                'mA', 'ma', 'MA',
                'time', 'Time', 'Time (s)', 'time (s)', 'Timer', 'timer',
                'FCD', 'fcd', 'FDD', 'fdd', 'FDD (cm)', 'fdd (cm)', 'FFD', 'ffd',
                'Tolerance Operator', 'tolerance operator', 'Tol Operator', 'tol operator',
                'Tolerance Sign', 'tolerance sign',
                'Tolerance Value (CoL)', 'Tolerance Value', 'tolerance value (col)', 'Tol Value', 'Tolerance',
            ]),
            linearityOfMasLoading: new Set([
                'mAs Range', 'mas range',
                'Average', 'average',
                'mR/mAs', 'mr/mas',
                'Measured mR 1', 'Measured mR 2', 'Measured mR 3', 'Measured mR 4', 'Measured mR 5',
                'measured mr 1', 'measured mr 2', 'measured mr 3', 'measured mr 4', 'measured mr 5',
                'Measured Output 1', 'Measured Output 2', 'Measured Output 3', 'Measured Output 4', 'Measured Output 5',
                'measured output 1', 'measured output 2', 'measured output 3', 'measured output 4', 'measured output 5',
                'Meas 1', 'Meas 2', 'Meas 3', 'Meas 4', 'Meas 5',
                'meas 1', 'meas 2', 'meas 3', 'meas 4', 'meas 5',
                'kV', 'kv', 'KV', 'kVp', 'kvp', 'KVp', 'KVP',
                'mA', 'ma', 'MA',
                'FCD', 'fcd', 'FDD', 'fdd', 'FDD (cm)', 'fdd (cm)', 'FFD', 'ffd',
                'Tolerance Operator', 'tolerance operator', 'Tol Operator', 'tol operator',
                'Tolerance Sign', 'tolerance sign',
                'Tolerance Value (CoL)', 'Tolerance Value', 'tolerance value (col)', 'Tol Value', 'Tolerance',
            ]),
            consistencyOfRadiationOutput: new Set([
                'kVp', 'kvp', 'Kvp',
                'mAs', 'mas',
                'Mean', 'mean', 'Average', 'average',
                'CoV', 'cov', 'COV',
                'Remarks', 'remarks', 'Remark', 'remark',
                'Meas 1', 'Meas 2', 'Meas 3', 'Meas 4', 'Meas 5',
                'meas 1', 'meas 2', 'meas 3', 'meas 4', 'meas 5',
                'Output 1', 'Output 2', 'Output 3', 'Output 4', 'Output 5',
                'output 1', 'output 2', 'output 3', 'output 4', 'output 5',
                'FFD', 'ffd', 'FDD (cm)', 'fdd (cm)',
                'FCD', 'fcd', 'FDD', 'fdd',
                'Tolerance Operator', 'tolerance operator', 'Tol Operator', 'tol operator',
                'Tolerance Value (CoV)', 'Tolerance Value', 'tolerance value (cov)', 'tolerance value',
                'Tol Value', 'tol value', 'Tolerance', 'tolerance',
            ]),
        };
        const isDynamicMeasHeader = (testName: string, header: string, map: Record<string, string>) => {
            const h = String(header || '').trim();
            if (!h) return false;
            if (map[h]) return false;
            if (!dynamicMeasFieldPrefixByTest[testName]) return false;
            return !fixedHeadersByTest[testName]?.has(h);
        };

        // Computed columns — leave empty in Excel; UI calculates these from raw inputs
        const computedFields: Record<string, Set<string>> = {
            accuracyOfOperatingPotential: new Set(['Average_kVp', 'Remarks']),
            accuracyOfIrradiationTime: new Set(['Error']),
            linearityOfMaLoading: new Set(['Average', 'mR_mAs']),
            linearityOfMasLoading: new Set(['Average', 'mR_mAs']),
            consistencyOfRadiationOutput: new Set(['Mean', 'CoV', 'Remarks', 'Average', 'Remark']),
            radiationLeakageLevel: new Set(['Table2_Max', 'Table2_Remark']),
            radiationProtectionSurvey: new Set(['mR_week', 'Status']),
        };

        for (let i = 0; i < rows.length; i++) {
            if (!rows[i] || !Array.isArray(rows[i])) continue;
            const row = rows[i].map(c => String(c || '').trim());
            const firstCell = row[0];

            // Be tolerant: allow "TEST:XYZ" or "TEST : XYZ" (with/without spaces)
            if (firstCell && /^TEST\s*:/i.test(firstCell)) {
                const testTitle = firstCell.replace(/^TEST\s*:/i, '').trim().toUpperCase();
                let matchedInternalName = '';
                for (const marker in testMarkerToInternalName) {
                    if (testTitle.startsWith(marker.toUpperCase())) {
                        matchedInternalName = testMarkerToInternalName[marker];
                        break;
                    }
                }

                currentTestName = matchedInternalName;
                isReadingTest = true;
                headers = [];
                sectionDynamicMeasCols = [];
                if (currentTestName) {
                    if (sectionRowCounter[currentTestName] === undefined) {
                        sectionRowCounter[currentTestName] = 0;
                    }
                }
                continue;
            }

            // If empty row, reset headers so next table within same section can be detected
            if (isReadingTest && row.every(c => !c)) {
                headers = [];
                sectionDynamicMeasCols = [];
                continue;
            }

            // Detect special "settings" rows that contain multiple label/value pairs on one line
            if (isReadingTest && headers.length === 0 && currentTestName) {
                const map = headerMap[currentTestName] || {};
                const allowsMultiPair = ['linearityOfMaLoading', 'radiationLeakageLevel', 'radiationProtectionSurvey', 'accuracyOfIrradiationTime', 'consistencyOfRadiationOutput'].includes(currentTestName);
                if (allowsMultiPair) {
                    // In mA linearity section, rows like
                    // "mA Station,33,12,123,,mR/mAs" are table headers,
                    // not key-value settings rows.
                    const hasMaLoadingHeaderSignature =
                        currentTestName === 'linearityOfMaLoading' &&
                        (row.some((c) => String(c || '').trim() === 'mA Station') ||
                            row.some((c) => String(c || '').trim() === 'mA Applied'));
                    if (hasMaLoadingHeaderSignature) {
                        // Let the header-detection logic below handle this row.
                    } else {
                    const pairs: { field: string; value: string }[] = [];
                    let hasHeaderLikeValue = false;
                    for (let idx = 0; idx < row.length - 1; idx += 2) {
                        const label = row[idx];
                        const value = row[idx + 1];
                        if (!label || !value) continue;
                        // Survey date is always taken from SRF / UI — never from Excel
                        if (/^survey\s*date$/i.test(String(label).trim())) continue;
                        const internalLabel = map[label];
                        const internalValueAsHeader = map[value];
                        if (internalLabel && value) {
                            pairs.push({ field: internalLabel, value });
                        }
                        if (internalLabel && internalValueAsHeader) {
                            // e.g. "mA Station, Measured mR 1" – this is actually a header row, not settings
                            hasHeaderLikeValue = true;
                        }
                    }
                    if (pairs.length > 0 && !hasHeaderLikeValue) {
                        sectionRowCounter[currentTestName] = (sectionRowCounter[currentTestName] || 0) + 1;
                        const rowIdx = sectionRowCounter[currentTestName];
                        pairs.forEach(p => {
                            data.push({
                                'Field Name': p.field,
                                'Value': p.value,
                                'Row Index': rowIdx,
                                'Test Name': currentTestName,
                            });
                        });
                        continue;
                    }
                    }
                }
            }

            // Detect key-value row (Vertical) or headers (Horizontal)
            if (isReadingTest && headers.length === 0 && currentTestName) {
                // Check if it's a key-value row: [Key, Value] where Key matches a field
                const fieldForKey = (headerMap[currentTestName] || {})[firstCell];
                if (fieldForKey && row[1] && row.slice(2).every(c => !c)) {
                    sectionRowCounter[currentTestName] = (sectionRowCounter[currentTestName] || 0) + 1;
                    data.push({
                        'Field Name': fieldForKey,
                        'Value': row[1],
                        'Row Index': sectionRowCounter[currentTestName],
                        'Test Name': currentTestName,
                    });
                    continue;
                }

                const matches = row.filter(c => (headerMap[currentTestName] || {})[c]).length;
                if (matches >= 2 || (matches === 1 && row.filter(c => c).length > 2)) {
                    headers = row;
                    sectionDynamicMeasCols = [];
                    const map = headerMap[currentTestName] || {};
                    headers.forEach((headerCell, idx) => {
                        if (isDynamicMeasHeader(currentTestName, headerCell, map)) {
                            sectionDynamicMeasCols.push(idx);
                        }
                    });
                    if (testsWithMeasLabelMeta.has(currentTestName)) {
                        const measLabels = sectionDynamicMeasCols
                            .map((idx) => String(row[idx] || '').trim())
                            .filter(Boolean);
                        if (measLabels.length > 0) {
                            data.push({
                                'Field Name': 'MeasColumnLabels',
                                'Value': measLabels.join(','),
                                'Row Index': 0,
                                'Test Name': currentTestName,
                            });
                        }
                    }
                    continue;
                } else if (matches === 1 && row.filter(c => c).length === 1) {
                    // Single cell matching a header? Could be a header row with 1 col or just noise.
                    // If it's the first non-empty row, let's assume it's headers.
                    headers = row;
                    continue;
                }
            }

            if (isReadingTest && currentTestName && headers.length > 0) {
                // Skip summary rows like "CoL,0.08" that are not measurement data
                const firstVal = String(row[0] || '').trim();
                if (/^col$/i.test(firstVal) && row.slice(1).filter(c => c).length <= 1) {
                    continue;
                }
                if (/^Tolerance Operator$/i.test(firstVal)) {
                    sectionRowCounter[currentTestName] = (sectionRowCounter[currentTestName] || 0) + 1;
                    data.push({
                        'Field Name': 'Tolerance_Operator',
                        'Value': row[1] || '',
                        'Row Index': sectionRowCounter[currentTestName],
                        'Test Name': currentTestName,
                    });
                    continue;
                }
                if (/^Tolerance Value/i.test(firstVal)) {
                    sectionRowCounter[currentTestName] = (sectionRowCounter[currentTestName] || 0) + 1;
                    data.push({
                        'Field Name': 'Tolerance',
                        'Value': row[1] || '',
                        'Row Index': sectionRowCounter[currentTestName],
                        'Test Name': currentTestName,
                    });
                    continue;
                }
                if (/^Remark$/i.test(firstVal)) {
                    continue;
                }

                sectionRowCounter[currentTestName]++;
                const rowIdx = sectionRowCounter[currentTestName];
                row.forEach((value, cellIdx) => {
                    const header = headers[cellIdx];
                    let internalField = (headerMap[currentTestName] || {})[header];
                    if (!internalField && currentTestName === 'consistencyOfRadiationOutput') {
                        const measMatch = String(header || '').trim().match(/^Meas\s+(\d+)$/i);
                        if (measMatch) {
                            internalField = `Measured_${parseInt(measMatch[1], 10) - 1}`;
                        }
                    }
                    if (!internalField && currentTestName === 'consistencyOfRadiationOutput') {
                        const outputMatch = String(header || '').trim().match(/^Output\s+(\d+)$/i);
                        if (outputMatch) {
                            internalField = `Measured_${parseInt(outputMatch[1], 10) - 1}`;
                        }
                    }
                    if (!internalField && dynamicMeasFieldPrefixByTest[currentTestName]) {
                        const dynIdx = sectionDynamicMeasCols.indexOf(cellIdx);
                        if (dynIdx >= 0) {
                            internalField = `${dynamicMeasFieldPrefixByTest[currentTestName]}${dynIdx}`;
                        }
                    }
                    if (!internalField || !value) return;
                    if (computedFields[currentTestName]?.has(internalField)) return;

                    let cellValue = String(value).trim();
                    if (internalField === 'mAs_Range') {
                        const coerced = coerceMasRangeLabel(cellValue);
                        if (!coerced) return;
                        cellValue = coerced;
                    }

                    data.push({
                        'Field Name': internalField,
                        'Value': cellValue,
                        'Row Index': rowIdx,
                        'Test Name': currentTestName,
                    });
                });
            }
        }
        return data;
    };

    const processCSVData = (csvData: any[]) => {
        const groupedData: { [key: string]: any[] } = {};
        csvData.forEach((row) => {
            const testName = row['Test Name'];
            if (testName) {
                if (!groupedData[testName]) groupedData[testName] = [];
                groupedData[testName].push(row);
            }
        });
        return groupedData;
    };

    const addYearsToDate = (dateStr: string, years: number): string => {
        if (!dateStr) return "";
        const base = dateStr.split("T")[0];
        const d = new Date(base);
        if (Number.isNaN(d.getTime())) return base;
        d.setFullYear(d.getFullYear() + years);
        d.setDate(d.getDate() - 1);
        return d.toISOString().split("T")[0];
    };

    const refreshAssignedTools = useCallback(async () => {
        if (!serviceId) return;
        try {
            const machineType = machineInfoRef.current?.machineType || "";
            const engineerId = machineInfoRef.current?.engineerId || "";
            const [toolsRes, machineToolsRes] = await Promise.all([
                getTools(serviceId).catch(() => null),
                engineerId && machineType
                    ? getAssignedToolsForEngineerByMachine(engineerId, machineType).catch(() => null)
                    : Promise.resolve(null),
            ]);
            const rawTools =
                machineToolsRes?.data?.toolsAssigned ||
                toolsRes?.data?.toolsAssigned ||
                [];
            const mappedTools = mapAssignedTools(
                machineType ? rawTools.filter((t: any) => toolMatchesMachine(t, machineType)) : rawTools
            );
            setTools((prev) => mergeToolStandards(mappedTools, prev));
        } catch (err) {
            console.error("Failed to refresh assigned tools:", err);
        }
    }, [serviceId]);

    useEffect(() => {
        const handleVisibilityChange = () => {
            if (document.visibilityState === "visible") {
                refreshAssignedTools();
            }
        };
        window.addEventListener("focus", refreshAssignedTools);
        document.addEventListener("visibilitychange", handleVisibilityChange);
        return () => {
            window.removeEventListener("focus", refreshAssignedTools);
            document.removeEventListener("visibilitychange", handleVisibilityChange);
        };
    }, [refreshAssignedTools]);

    // Only fetch initial service details and tools — NOT saved report
    useEffect(() => {
        const fetchInitialData = async () => {
            if (!serviceId) return;

            try {
                setLoading(true);
                const [detailsRes, toolsRes] = await Promise.all([
                    getDetails(serviceId),
                    getTools(serviceId).catch(() => null),
                ]);

                const data = detailsRes.data;
                const firstTest = data.qaTests[0];

                setDetails(data);

                const srfDateStr = data.completedAt ? new Date(data.completedAt).toISOString().split("T")[0] : "";
                const rawTestDate = firstTest?.qatestSubmittedAt || firstTest?.createdAt || qaTestDate || "";
                const baseTestDate = rawTestDate ? (typeof rawTestDate === "string" ? rawTestDate.split("T")[0] : "") : "";
                const dueDate = baseTestDate ? addYearsToDate(baseTestDate, 5) : "";

                setMinIssueDate(baseTestDate || "");
                // Pre-fill form from service details
                setFormData({
                    customerName: data.hospitalName,
                    address: data.hospitalAddress,
                    srfNumber: data.srfNumber,
                    srfDate: srfDateStr || baseTestDate || "",
                    reportULRNumber: firstTest?.reportULRNumber || "",
                    testReportNumber: firstTest?.qaTestReportNumber || "",
                    issueDate: new Date().toISOString().split("T")[0],
                    nomenclature: data.machineType,
                    make: "",
                    model: data.machineModel,
                    slNumber: data.serialNumber,
                    condition: "OK",
                    testingProcedureNumber: "",
                    pages: "",
                    testDate: baseTestDate,
                    testDueDate: dueDate,
                    location: "At site",
                    temperature: "",
                    humidity: "",
                    engineerNameRPId: data.engineerAssigned?.name || "",
          rpId: data.rpId || "",
                    category: data.category || "",
                    authorizedSignatory: "",
                });

                const machineType = String(data.machineType || "Dental Cone Beam CT").trim();
                const engineerId =
                    data.engineerAssigned?._id ||
                    data.engineerAssigned?.id ||
                    (typeof data.engineerAssigned === "string" ? data.engineerAssigned : "");
                machineInfoRef.current = { machineType, engineerId: String(engineerId || "") };
                const machineToolsRes = engineerId
                    ? await getAssignedToolsForEngineerByMachine(String(engineerId), machineType).catch(() => null)
                    : null;

                const rawTools =
                    machineToolsRes?.data?.toolsAssigned ||
                    toolsRes?.data?.toolsAssigned ||
                    [];
                const mappedTools = mapAssignedTools(
                    rawTools.filter((t: any) => toolMatchesMachine(t, machineType))
                );
                setTools((prev) => mergeToolStandards(mappedTools, prev));
            } catch (err: any) {
                console.error("Failed to load initial data:", err);
            } finally {
                setLoading(false);
            }
        };

        fetchInitialData();
    }, [serviceId]);

    // Close modal and set timer choice
    const handleTimerChoice = async (choice: boolean) => {
    setHasTimer(choice);
    setShowTimerModal(false);
    if (serviceId) {
      localStorage.setItem(`cbct_timer_choice_${serviceId}`, JSON.stringify(choice));
      try {
        await saveTimerPreference(serviceId, choice);
      } catch (err) {
        console.error("Failed to save timer preference:", err);
      }
    }
  }

    // When spreadsheet URL(s) provided (redirect from ServiceDetails2), don't show timer modal — config will be set from Excel if format matches
    useEffect(() => {
        if (csvFileUrl || csvFileUrls?.length) setShowTimerModal(false);
    }, [csvFileUrl, csvFileUrls]);

    const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const { name, value } = e.target;
        setFormData(prev => ({ ...prev, [name]: value }));
    };

    const isSaved = (raw: any): boolean => {
        if (raw == null) return false;
        if (typeof raw !== "object") return false;
        if (raw.success && raw.data != null) return true;
        if (raw.data && typeof raw.data === "object" && (raw.data as any)._id) return true;
        const data = raw.data !== undefined ? raw.data : raw;
        if (data == null || typeof data !== "object") return false;
        if ((data as any)._id) return true;
        if (Array.isArray((data as any).measurements) && (data as any).measurements.length > 0) return true;
        if (Array.isArray((data as any).table2) && (data as any).table2.length > 0) return true;
        if (Array.isArray((data as any).irradiationTimes) && (data as any).irradiationTimes.length > 0) return true;
        if (Array.isArray((data as any).readings) && (data as any).readings.length > 0) return true;
        if (Array.isArray((data as any).outputRows) && (data as any).outputRows.length > 0) return true;
        if (Array.isArray((data as any).leakageMeasurements) && (data as any).leakageMeasurements.length > 0) return true;
        return false;
    };

    const getUnsavedTestNames = async (): Promise<string[]> => {
        const checks: { name: string; check: () => Promise<boolean> }[] = [
            { name: "Accuracy Of Operating Potential", check: async () => { try { return isSaved(await getAccuracyOfOperatingPotentialByServiceIdForCBCT(serviceId)); } catch { return false; } } },
            { name: "Consistency Of Radiation Output", check: async () => { try { return isSaved(await getConsistencyOfRadiationOutputByServiceIdForCBCT(serviceId)); } catch { return false; } } },
            { name: "Radiation Leakage Level", check: async () => { try { return isSaved(await getRadiationLeakageLevelByServiceIdForCBCT(serviceId)); } catch { return false; } } },
            { name: "Details Of Radiation Protection", check: async () => { try { return isSaved(await getRadiationProtectionSurveyByServiceIdForCBCT(serviceId)); } catch { return false; } } },
        ];
        if (hasTimer === true) {
            checks.push({ name: "Accuracy Of Irradiation Time", check: async () => { try { return isSaved(await getAccuracyOfIrradiationTimeByServiceIdForCBCT(serviceId)); } catch { return false; } } });
            checks.push({ name: "Linearity Of mA Loading", check: async () => { try { return isSaved(await getLinearityOfMaLoadingByServiceIdForCBCT(serviceId)); } catch { return false; } } });
        } else if (hasTimer === false) {
            checks.push({ name: "Linearity Of mAs Loading", check: async () => { try { return isSaved(await getLinearityOfMaLoadingByServiceIdForCBCT(serviceId)); } catch { return false; } } });
        }
        const results = await Promise.all(checks.map(async (c) => ({ name: c.name, saved: await c.check() })));
        return results.filter((r) => !r.saved).map((r) => r.name);
    };

    const handleSaveHeader = async () => {
        setSaving(true);
        setSaveSuccess(false);
        setSaveError(null);

        try {
            if (minIssueDate && formData.issueDate && formData.issueDate < minIssueDate) {
                toast.error("Issue date must be equal to or greater than the QA test submitted date.");
                setSaving(false);
                return;
            }
            const unsaved = await getUnsavedTestNames();
            if (unsaved.length > 0) {
                const message =
                    unsaved.length === 1
                        ? `${unsaved[0]} table is not saved. Please fill and save this test table before saving the report header.`
                        : `You must fill and save all test tables before saving the report header. Missing: ${unsaved.join(", ")}.`;
                setSaveError(message);
                toast.error(message, { duration: 5000 });
                setSaving(false);
                return;
            }

            const payload = {
                ...formData,
                hasTimer, // Include timer preference in saved report header
                rpid: formData.rpId,
                rpID: formData.rpId,
                RPId: formData.rpId,
                RPID: formData.rpId,
                toolsUsed: tools.map(t => ({
                    tool: t.certificate || null,
                    SrNo: t.SrNo,
                    nomenclature: t.nomenclature,
                    make: t.make,
                    model: t.model,
                    range: t.range,
                    calibrationCertificateNo: t.calibrationCertificateNo,
                    calibrationValidTill: t.calibrationValidTill,
                    certificate: t.certificate,
                    // uncertainity: t.uncertainity,
                })),
                notes: [
                    { slNo: "5.1", text: "The Test Report relates only to the above item only." },
                    { slNo: "5.2", text: "Publication or reproduction of this Certificate in any form other than by complete set of the whole report & in the language written, is not permitted without the written consent of ABPL." },
                    { slNo: "5.3", text: "Corrections/erasing invalidates the Test Report." },
                    { slNo: "5.4", text: "Referred standard for Testing: AERB Test Protocol 2016 - AERB/RF-MED/SC-3 (Rev. 2) Quality Assurance Formats." },
                    { slNo: "5.5", text: "Any error in this Report should be brought to our knowledge within 30 days from the date of this report." },
                    { slNo: "5.6", text: "Results reported are valid at the time of and under the stated conditions of measurements." },
                    { slNo: "5.7", text: "Name, Address & Contact detail is provided by Customer." },
                ],
            };

            await saveReportHeaderForCBCT(serviceId, payload);
      await pdfSave.saveReportPdfAfterHeader();
      toast.success("Report header saved successfully");
            setSaveSuccess(true);
            setTimeout(() => setSaveSuccess(false), 4000);
        } catch (err: any) {
            setSaveError(err?.response?.data?.message || "Failed to save report header");
        } finally {
            setSaving(false);
        }
    };
    // Load report header and test IDs
    useEffect(() => {
        const loadReportHeader = async () => {
            if (!serviceId) return;
            if (csvFileUrl || csvFileUrls?.length) return; // Timer/config will be set from Excel in fetchAndProcessFile
            try {
                const res = await getReportHeaderForCBCT(serviceId);
                if (res?.exists && res?.data) {
          if (typeof res.data.hasTimer === "boolean") {
            setHasTimer(res.data.hasTimer);
            setShowTimerModal(false);
          }
                    // Update form data from report header
                    setFormData(prev => ({
                        ...prev,
                        customerName: res.data.customerName || prev.customerName,
                        address: res.data.address || prev.address,
                        srfNumber: res.data.srfNumber || prev.srfNumber,
                        srfDate: res.data.srfDate || prev.srfDate,
                        reportULRNumber: res.data.reportULRNumber || prev.reportULRNumber,
                        testReportNumber: res.data.testReportNumber || prev.testReportNumber,
                        issueDate: res.data.issueDate || prev.issueDate,
                        nomenclature: res.data.nomenclature || prev.nomenclature,
                        make: res.data.make || prev.make,
                        model: res.data.model || prev.model,
                        slNumber: res.data.slNumber || prev.slNumber,
                        category: res.data.category || prev.category,
                        condition: res.data.condition || prev.condition,
                        testingProcedureNumber: res.data.testingProcedureNumber || prev.testingProcedureNumber,
                        testDate: res.data.testDate || prev.testDate,
                        testDueDate: res.data.testDueDate || prev.testDueDate,
                        location: res.data.location || prev.location || "At site",
                        temperature: res.data.temperature || prev.temperature,
                        humidity: res.data.humidity || prev.humidity,
                        engineerNameRPId: res.data.engineerNameRPId || prev.engineerNameRPId,
            rpId: res.data.rpId || prev.rpId,
                        authorizedSignatory: (typeof res.data.authorizedSignatory === "object" ? res.data.authorizedSignatory?._id : res.data.authorizedSignatory) || prev.authorizedSignatory || "",
                    }));
                    if (res.data.testDate) setMinIssueDate(res.data.testDate);

                    // Load existing notes, or use default if none exist
                    if (res.data.notes && Array.isArray(res.data.notes) && res.data.notes.length > 0) {
                        const notesTexts = res.data.notes.map((n: any) => n.text || n);
                        setNotes(notesTexts);
                    } else {
                        setNotes(defaultNotes);
                    }

                    if (Array.isArray(res.data.toolsUsed) && res.data.toolsUsed.length > 0) {
                        const headerTools = mapHeaderTools(res.data.toolsUsed);
                        setTools((prev) => {
                            const keyOf = (t: Standard) =>
                                [t.nomenclature, t.make, t.model, t.SrNo, t.calibrationCertificateNo]
                                    .map((s) => String(s || "").toLowerCase().trim())
                                    .join("|");
                            const allowed = new Set(prev.map(keyOf));
                            const filtered =
                                allowed.size > 0 ? headerTools.filter((t) => allowed.has(keyOf(t))) : headerTools;
                            return mergeToolStandards(filtered, prev);
                        });
                    }

                    // Save test IDs
                    const testIds = {
                        AccuracyOfIrradiationTimeCBCT: res.data.AccuracyOfIrradiationTimeCBCT?._id || res.data.AccuracyOfIrradiationTimeCBCT,
                        AccuracyOfOperatingPotentialCBCT: res.data.AccuracyOfOperatingPotentialCBCT?._id || res.data.AccuracyOfOperatingPotentialCBCT,
                        OutputConsistencyForCBCT: res.data.OutputConsistencyForCBCT?._id || res.data.OutputConsistencyForCBCT,
                        LinearityOfMaLoadingCBCT: res.data.LinearityOfMaLoadingCBCT?._id || res.data.LinearityOfMaLoadingCBCT,
                        RadiationLeakageTestCBCT: res.data.RadiationLeakageTestCBCT?._id || res.data.RadiationLeakageTestCBCT,
                        RadiationProtectionSurveyCBCT: res.data.RadiationProtectionSurveyCBCT?._id || res.data.RadiationProtectionSurveyCBCT,
                    };
                    setSavedTestIds(testIds);

                    // If AccuracyOfIrradiationTimeCBCT exists, set hasTimer to true
                    if (testIds.AccuracyOfIrradiationTimeCBCT) {
                        setHasTimer(true);
                        setShowTimerModal(false);
                    } else {
                        // Check localStorage for saved choice
                        const savedChoice = localStorage.getItem(`cbct_timer_choice_${serviceId}`);
                        if (savedChoice !== null) {
                            setHasTimer(JSON.parse(savedChoice));
                            setShowTimerModal(false);
                        } else {
                            // Only show modal if no saved choice and no existing test
                            setShowTimerModal(true);
                        }
                    }
                } else {
                    // No report header exists, check localStorage
                    const savedChoice = localStorage.getItem(`cbct_timer_choice_${serviceId}`);
                    if (savedChoice !== null) {
                        setHasTimer(JSON.parse(savedChoice));
                        setShowTimerModal(false);
                    } else {
                        // Show modal only if no saved choice
                        setShowTimerModal(true);
                    }
                }
            } catch (err) {
                console.log("No report header found or failed to load:", err);
                // On error, check localStorage
                const savedChoice = localStorage.getItem(`cbct_timer_choice_${serviceId}`);
                if (savedChoice !== null) {
                    setHasTimer(JSON.parse(savedChoice));
                    setShowTimerModal(false);
                } else {
                    setShowTimerModal(true);
                }
            }
        };
        loadReportHeader();
    }, [serviceId, csvFileUrl, csvFileUrls]);

    // Fetch and process file from URL(s) for auto-fill. Soft-fail if format doesn't match.
    useEffect(() => {
        const fetchAndProcessFile = async () => {
            const urls = resolvePrefillSpreadsheetUrls(csvFileUrl, csvFileUrls);
            if (!urls.length) {
                console.log('CBCT: No csvFileUrl(s) provided, skipping file fetch');
                return;
            }

            const TOAST_ID = 'csv-loading';
            toast.loading('Loading Excel data from file...', { id: TOAST_ID });

            let matched = false;
            for (const url of urls) {
                try {
                    console.log('CBCT: Fetching file from URL:', url);
                    const isExcel = isExcelFileUrl(url);
                    let grouped: Record<string, any[]> = {};

                    if (isExcel) {
                        const response = await proxyFile(url);
                        const blob = response.data instanceof Blob ? response.data : new Blob([response.data]);
                        const arrayBuffer = await blob.arrayBuffer();
                        const workbook = XLSX.read(arrayBuffer, { type: 'array' });
                        const wsname = workbook.SheetNames[0];
                        const worksheet = workbook.Sheets[wsname];
                        const jsonData = sheetRowsFromWorksheet(worksheet);
                        const parsed = parseHorizontalData(jsonData as any[]);
                        grouped = processCSVData(parsed);
                    } else {
                        const response = await proxyFile(url);
                        const blob = response.data instanceof Blob ? response.data : new Blob([response.data]);
                        const text = await blob.text();
                        const rows = text.split('\n').map((line: any) => line.split(','));
                        const parsed = parseHorizontalData(rows);
                        grouped = processCSVData(parsed);
                    }

                    const hasSections = Object.values(grouped).some((rows) => Array.isArray(rows) && rows.length > 0);
                    if (!hasSections) {
                        console.warn('CBCT: Spreadsheet has no matching sections, trying next URL if any:', url);
                        continue;
                    }

                    setCsvData(grouped);
                    
                    // Determine hasTimer from the Excel data structure:
                    // - If accuracyOfIrradiationTime exists OR linearityOfMaLoading exists → timer = true
                    // - If linearityOfMasLoading exists → timer = false
                    // - Prefer explicit timer test data, then check linearity type
                    let hasTimerSection = false;
                    if (grouped['accuracyOfIrradiationTime']?.length || grouped['linearityOfMaLoading']?.length) {
                        hasTimerSection = true;
                    } else if (grouped['linearityOfMasLoading']?.length) {
                        hasTimerSection = false;
                    }
                    
                    setHasTimer(hasTimerSection);
                    setShowTimerModal(false);
                    if (serviceId) {
                        localStorage.setItem(`cbct_timer_choice_${serviceId}`, JSON.stringify(hasTimerSection));
                        try { await saveTimerPreference(serviceId, hasTimerSection); } catch (e) { console.error("Failed to persist timer preference:", e); }
                    }
                    toast.success('File data loaded successfully!', { id: TOAST_ID });
                    setAwaitingExcelConfig(false);
                    matched = true;
                    break;
                } catch (error: any) {
                    console.warn('CBCT: Failed to load/parse spreadsheet URL (will try next if any):', url, error);
                }
            }

            if (!matched) {
                console.warn('QA Raw spreadsheet format not matched; opening empty report for manual creation.');
                toast.dismiss(TOAST_ID);
                setShowTimerModal(true);
                setAwaitingExcelConfig(false);
            }
        };

        fetchAndProcessFile();
    }, [csvFileUrl, csvFileUrls]);

    if (loading) {
        return (
            <div className="min-h-screen bg-gray-50 flex items-center justify-center">
                <div className="text-xl font-medium text-gray-700">Loading report form...</div>
            </div>
        );
    }

    if (!details) {
        return (
            <div className="min-h-screen bg-gray-50 flex items-center justify-center text-red-600">
                Failed to load service details. Please try again.
            </div>
        );
    }

    // MODAL POPUP — only when not coming from Excel URL (csvFileUrl)
    if (showTimerModal && hasTimer === null) {
        return (
            <div className="fixed inset-0 bg-black bg-opacity-60 flex items-center justify-center z-50">
                <div className="bg-white rounded-2xl shadow-2xl p-8 max-w-md mx-4 transform scale-105 animate-in fade-in duration-300">
                    <h3 className="text-2xl font-bold text-gray-800 mb-4">Timer Test Availability</h3>
                    <p className="text-gray-600 mb-8">
                        Does this Dental Cone Beam CT unit have a selectable <strong>Irradiation Time (Timer)</strong> setting?
                    </p>
                    <div className="flex gap-4 justify-center">
                        <button
                            onClick={() => handleTimerChoice(true)}
                            className="px-8 py-3 bg-green-600 text-white font-bold rounded-lg hover:bg-green-700 transition transform hover:scale-105"
                        >
                            Yes, Has Timer
                        </button>
                        <button
                            onClick={() => handleTimerChoice(false)}
                            className="px-8 py-3 bg-red-600 text-white font-bold rounded-lg hover:bg-red-700 transition transform hover:scale-105"
                        >
                            No Timer
                        </button>
                    </div>

                </div>
            </div>
        );
    }

    // When Excel is loading from URL, show loading until timer config is inferred (or soft-fail clears awaitingExcelConfig)
    if (awaitingExcelConfig && hasTimer === null) {
        return (
            <div className="min-h-screen bg-gray-50 flex items-center justify-center">
                <div className="text-xl font-medium text-gray-700">
                    Loading Excel data and configuring report...
                </div>
            </div>
        );
    }

    const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (evt) => {
            const bstr = evt.target?.result;
            const wb = XLSX.read(bstr, { type: 'binary' });
            const wsname = wb.SheetNames[0];
            const ws = wb.Sheets[wsname];
            const jsonData = sheetRowsFromWorksheet(ws);

            const rawParsed = parseHorizontalData(jsonData as any[]);
            const grouped = processCSVData(rawParsed);
            console.log("Parsed & Grouped CSV Data:", grouped);
            setCsvData(grouped);
            toast.success("Excel data imported successfully!");
        };
        reader.readAsBinaryString(file);
    };

    const handleExportSavedData = async () => {
        if (!serviceId) return;
        setIsExporting(true);
        try {
            const pageData = exportRegistry?.collect() ?? {};

            const fetchSaved = async (fn: () => Promise<any>) => {
                try {
                    return (await fn()) ?? null;
                } catch {
                    return null;
                }
            };

            const resolveSection = async (pageValue: unknown, fetchFn: () => Promise<any>) => {
                if (pageValue != null) return pageValue;
                return fetchSaved(fetchFn);
            };

            const exportData = {
                accuracyOfOperatingPotential: await resolveSection(
                    pageData.accuracyOfOperatingPotential,
                    () => getAccuracyOfOperatingPotentialByServiceIdForCBCT(serviceId)
                ),
                accuracyOfIrradiationTime: await resolveSection(
                    pageData.accuracyOfIrradiationTime,
                    () => getAccuracyOfIrradiationTimeByServiceIdForCBCT(serviceId)
                ),
                linearityOfMaLoading: await resolveSection(
                    pageData.linearityOfMaLoading,
                    () => getLinearityOfMaLoadingByServiceIdForCBCT(serviceId)
                ),
                outputConsistency: await resolveSection(
                    pageData.outputConsistency,
                    () => getConsistencyOfRadiationOutputByServiceIdForCBCT(serviceId)
                ),
                radiationLeakage: await resolveSection(
                    pageData.radiationLeakage,
                    () => getRadiationLeakageLevelByServiceIdForCBCT(serviceId)
                ),
                radiationProtectionSurvey: await resolveSection(
                    pageData.radiationProtectionSurvey,
                    () => getRadiationProtectionSurveyByServiceIdForCBCT(serviceId)
                ),
            };

            const wb = createCBCTUploadableExcel(exportData);
            const reportNumber = String(formData.testReportNumber || "")
                .trim()
                .replace(/[<>:"/\\|?*\x00-\x1F]+/g, "_");
            XLSX.writeFile(wb, `CBCT_${reportNumber || "Report"}.xlsx`);
            toast.success("Report data exported!");

        } catch (err) {
            console.error(err);
            toast.error("Failed to export data");
        } finally {
            setIsExporting(false);
        }
    };

    // Helper to trigger hidden file input
    const triggerFileInput = () => {
        document.getElementById('excel-upload')?.click();
    };

    return (
        <div className="max-w-7xl mx-auto bg-white shadow-lg rounded-xl p-8 mt-8">

      <ReportPdfCaptureHost
        active={pdfSave.pdfCaptureActive}
        serviceId={serviceId}
        refreshKey={pdfSave.reportPreviewRefreshKey}
        autoSavePdfToken={pdfSave.autoSavePdfToken}
        onReportLoaded={pdfSave.onReportLoaded}
        onPdfSaveComplete={pdfSave.onPdfSaveComplete}
        ViewComponent={ViewServiceReportCBCT}
        saveReportPdf={saveReportPdfForCBCT}
        pdfFilenamePrefix="CBCT"
      />
            <h1 className="text-3xl font-bold text-center text-gray-800 mb-8">
                Generate Dental Cone Beam CT QA Test Report
            </h1>

            {/* Excel Actions */}
            <div className="flex flex-wrap gap-4 justify-center mb-8">
             

                <div className="relative">
                    <input
                        type="file"
                        id="excel-upload"
                        accept=".xlsx, .xls ,.csv"
                        onChange={handleFileUpload}
                        className="hidden"
                    />
                    <button
                        onClick={triggerFileInput}
                        className="px-6 py-2 bg-teal-600 text-white font-semibold rounded-lg hover:bg-teal-700 transition shadow"
                    >
                        Import Excel Data
                    </button>
                </div>
                <button
                    onClick={handleExportSavedData}
                    disabled={isExporting}
                    className={`px-6 py-2 bg-blue-600 text-white font-semibold rounded-lg hover:bg-blue-700 transition shadow ${isExporting ? 'opacity-50 cursor-not-allowed' : ''}`}
                >
                    {isExporting ? 'Exporting...' : 'Export Excel'}
                </button>
            </div>

            {/* Customer Info */}
            <section className="mb-10 bg-gray-50 p-6 rounded-lg">
                <h2 className="text-xl font-semibold text-blue-700 mb-4">1. Name and Address of Customer</h2>
                <div className="grid md:grid-cols-2 gap-6">
                    <div>
                        <label className="block font-medium mb-1">Customer Name</label>
                        <input type="text" name="customerName" value={formData.customerName} onChange={handleInputChange} readOnly className="w-full border rounded-md px-3 py-2 bg-gray-100" />
                    </div>
                    <div>
                        <label className="block font-medium mb-1">Address</label>
                        <input type="text" name="address" value={formData.address} onChange={handleInputChange} readOnly className="w-full border rounded-md px-3 py-2 bg-gray-100" />
                    </div>
                </div>
            </section>

            {/* Reference */}
            <section className="mb-10 bg-gray-50 p-6 rounded-lg">
                <h2 className="text-xl font-semibold text-blue-700 mb-4">2. Customer Reference</h2>
                <div className="grid md:grid-cols-2 gap-6">
                    <div>
                        <label className="block font-medium mb-1">2.1 SRF Number</label>
                        <input type="text" value={formData.srfNumber} readOnly className="w-full border rounded-md px-3 py-2 bg-gray-100" />
                    </div>
                    <div>
                        <label className="block font-medium mb-1">SRF Date</label>
                        <input type="date" name="srfDate" value={formData.srfDate} readOnly className="w-full border rounded-md px-3 py-2 bg-gray-100" />
                    </div>
                    <div>
                        <label className="block font-medium mb-1">2.2 Test Report Number</label>
                        <input type="text" name="testReportNumber" value={formData.testReportNumber} onChange={handleInputChange} className="w-full border rounded-md px-3 py-2" />
                    </div>
                    <div>
                        <label className="block font-medium mb-1">Issue Date</label>
                        <input type="date" name="issueDate" value={formData.issueDate} min={minIssueDate || undefined} onChange={handleInputChange} className="w-full border rounded-md px-3 py-2" title={minIssueDate ? `Must be on or after QA test date (${minIssueDate})` : undefined} />
                    </div>
                </div>
            </section>

            {/* Device Details */}
            <section className="mb-10 bg-gray-50 p-6 rounded-lg">
                <h2 className="text-xl font-semibold text-blue-700 mb-4">3. Details of Device Under Test</h2>
                <div className="grid md:grid-cols-3 gap-6">
                    {[
                        { label: "Nomenclature", name: "nomenclature", readOnly: true },
                        { label: "Make", name: "make" },
                        { label: "Model", name: "model" },
                        { label: "Serial Number", name: "slNumber" },
                        { label: "Category", name: "category" },
                        { label: "Condition of Test Item", name: "condition" },
                        { label: "Testing Procedure Number", name: "testingProcedureNumber" },
                        { label: "No. of Pages", name: "pages" },
                        { label: "Test Date", name: "testDate", type: "date", readOnly: true },
                        { label: "Test Due Date", name: "testDueDate", type: "date", readOnly: true },
                        { label: "Location", name: "location" },
                        { label: "Temperature (°C)", name: "temperature", type: "number" },
                        { label: "Humidity (%)", name: "humidity", type: "number" },
            { label: "RP Id", name: "rpId" },
                    ].map(field => (
                        <div key={field.name}>
                            <label className="block font-medium mb-1">{field.label}</label>
                            <input
                                type={field.type || "text"}
                                name={field.name}
                                value={(formData as any)[field.name]}
                                onChange={handleInputChange}
                                readOnly={field.readOnly}
                                className={`w-full border rounded-md px-3 py-2 ${field.readOnly ? "bg-gray-100" : ""}`}
                            />
                        </div>
                    ))}
                </div>
            </section>

            
            <section className="mb-8">
                <h2 className="text-lg font-semibold text-blue-700 mb-3">Authorized Signatory</h2>
                <div className="max-w-xl">
                    <AuthorizedSignatorySelect
                        value={formData.authorizedSignatory}
                        onChange={(selected) =>
                            setFormData((prev) => ({
                                ...prev,
                                authorizedSignatory: selected?._id || "",
                            }))
                        }
                    />
                </div>
            </section>

            <Standards standards={tools} />
            <Notes initialNotes={notes} onChange={setNotes} />

            {/* Save & View */}
            <div className="my-10 flex justify-end gap-6">
                {saveSuccess && (
                    <div className="fixed top-4 right-4 bg-green-600 text-white px-6 py-3 rounded-lg shadow-lg z-50">
                        Report Header Saved Successfully!
                    </div>
                )}
                {saveError && (
                    <div className="text-red-600 bg-red-50 px-4 py-3 rounded-lg border border-red-300">
                        {saveError}
                    </div>
                )}

                <button
                    onClick={handleSaveHeader}
                    disabled={saving}
                    className={`px-8 py-3 rounded-lg font-bold text-white transition ${saving ? "bg-gray-500" : "bg-green-600 hover:bg-green-700"
                        }`}
                >
                    {saving ? "Saving..." : "Save Report Header"}
                </button>
                <button
                    onClick={async () => {
                        const unsaved = await getUnsavedTestNames();
                        if (unsaved.length > 0) {
                            const message =
                                unsaved.length === 1
                                    ? `${unsaved[0]} table is not saved. Please fill and save this test table before viewing the report.`
                                    : `You must fill and save all test tables before viewing the report. Missing: ${unsaved.join(", ")}.`;
                            toast.error(message, { duration: 5000 });
                            return;
                        }
                        navigate(`/admin/orders/view-service-report-dental-cone-beam-ct?serviceId=${serviceId}`);
                    }}
                    className="px-8 py-3 bg-blue-600 text-white font-bold rounded-lg hover:bg-blue-700 transition"
                >
                    View Generated Report
                </button>
            </div>

            {/* Test Tables */}
            <div className="mt-12">
                <h2 className="text-2xl font-bold text-gray-800 mb-6">QA Tests</h2>
                {[
                    // Timer Test — Only if user said YES
                    ...(hasTimer === true
                        ? [
                            {
                                title: "Accuracy Of Irradiation Time",
                                component: <AccuracyOfIrradiationTime
                                    serviceId={serviceId}
                                    testId={savedTestIds.AccuracyOfIrradiationTimeCBCT || null}
                                    onTestSaved={(id) => setSavedTestIds(prev => ({ ...prev, AccuracyOfIrradiationTimeCBCT: id }))}
                                    csvData={csvData?.accuracyOfIrradiationTime}
                                />,
                            },
                        ]
                        : []),
                    {
                        title: "Accuracy Of Operating Potential",
                        component: <AccuracyOfOperatingPotential
                            serviceId={serviceId}
                            testId={savedTestIds.AccuracyOfOperatingPotentialCBCT || null}
                            onTestSaved={(id) => setSavedTestIds(prev => ({ ...prev, AccuracyOfOperatingPotentialCBCT: id }))}
                            csvData={csvData?.accuracyOfOperatingPotential}
                        />
                    },
                    // Linearity Test — Conditional
                    ...(hasTimer === true
                        ? [
                            {
                                title: "Linearity Of mA Loading",
                                component: <LinearityOfmALoading
                                    serviceId={serviceId}
                                    testId={savedTestIds.LinearityOfMaLoadingCBCT || undefined}
                                    csvData={csvData?.linearityOfMaLoading}
                                />,
                            },
                        ]
                        : hasTimer === false
                            ? [
                                {
                                    title: "Linearity Of mAs Loading",
                                    component: <LinearityOfMasLoading
                                        serviceId={serviceId}
                                        testId={savedTestIds.LinearityOfMaLoadingCBCT || null}
                                        onTestSaved={(id) => setSavedTestIds(prev => ({ ...prev, LinearityOfMaLoadingCBCT: id }))}
                                        csvData={csvData?.linearityOfMasLoading}
                                    />,
                                },
                            ]
                            : []),

                    {
                        title: "Consistency Of Radiation Output",
                        component: <ConsistencyOfRadiationOutput
                            serviceId={serviceId}
                            testId={savedTestIds.OutputConsistencyForCBCT || null}
                            onTestSaved={(id) => setSavedTestIds(prev => ({ ...prev, OutputConsistencyForCBCT: id }))}
                            csvData={csvData?.consistencyOfRadiationOutput}
                        />
                    },
                    {
                        title: "Radiation Leakage Level",
                        component: <RadiationLeakageLevel
                            serviceId={serviceId}
                            testId={savedTestIds.RadiationLeakageTestCBCT || undefined}
                            onTestSaved={(id) => setSavedTestIds(prev => ({ ...prev, RadiationLeakageTestCBCT: id }))}
                            onRefresh={() => {
                                // ensure saved test id state is refreshed after first save
                                getReportHeaderForCBCT(serviceId).then((res: any) => {
                                    const id = res?.data?.RadiationLeakageTestCBCT?._id || res?.data?.RadiationLeakageTestCBCT;
                                    if (id) {
                                        setSavedTestIds(prev => ({ ...prev, RadiationLeakageTestCBCT: id }));
                                    }
                                }).catch(() => { });
                            }}
                            csvData={csvData?.radiationLeakageLevel}
                        />
                    },
                    // { title: "Equipment Setting", component: <EquipmentSetting /> },
                    // { title: "Maximum Radiation Level", component: <MaximumRadiationLevel /> },
                    {
                        title: "Details Of Radiation Protection",
                        component: <DetailsOfRadiationProtection
                            serviceId={serviceId}
                            csvData={csvData?.radiationProtectionSurvey}
                            initialSurveyDate={qaTestDate ?? formData.testDate ?? undefined}
                        />
                    },

                ].map((item, i) => (
                    <Disclosure key={i} defaultOpen={i === 0}>
                        {({ open }) => (
                            <>
                                <Disclosure.Button className="w-full flex justify-between items-center px-6 py-4 text-left font-semibold text-gray-800 bg-gray-100 hover:bg-gray-200 rounded-lg mb-2 transition">
                                    <span>{item.title}</span>
                                    <ChevronDownIcon className={`w-6 h-6 transition-transform ${open ? "rotate-180" : ""}`} />
                                </Disclosure.Button>
                                <Disclosure.Panel className="border border-gray-300 rounded-b-lg p-6 bg-gray-50 mb-6">
                                    {item.component}
                                </Disclosure.Panel>
                            </>
                        )}
                    </Disclosure>
                ))}
            </div>
        </div>
    );
};

const DentalConeBeamCT: React.FC<{ serviceId: string; qaTestDate?: string | null; csvFileUrl?: string | null; csvFileUrls?: string[] }> = (props) => (
    <TestExportRegistryProvider>
        <DentalConeBeamCTContent {...props} />
    </TestExportRegistryProvider>
);

export default DentalConeBeamCT;

