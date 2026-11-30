// src/components/reports/ViewServiceReportOPG.tsx
import { normalizePlusMinusSign } from "../shared/mainTestTableDisplay";
import React, { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { getDetails, getReportHeaderForOPG, getTools, getAssignedToolsForEngineerByMachine , saveReportPdfForOPG } from "../../../../../../api";
import { generatePDF } from "../../../../../../utils/generatePDF";
import {
  EmbeddedViewReportPdfProps,
  getEmbeddedReportContentId,
  saveGeneratedReportPdfToDb,
  useEmbeddedReportPdfAutoSave,
} from "../shared/embeddedViewReportPdf";
import MainTestTableForOPG from "./MainTestTableForOPG";
import { ReportPdfPageHeader } from "../RadiographyFixed/component/Header";
import { ReportPdfPageFooter } from "../RadiographyFixed/component/Footer";
import { ReportPdfPageFooterEnd } from "../RadiographyFixed/component/FooterEnd";
import { ReportPdfPageNoteQR } from "../RadiographyFixed/component/NoteQR";
import { ReportPdfPageDeclaration } from "../RadiographyFixed/component/Declaration";
import { evaluateTotalFiltrationPassFail } from "../totalFiltrationPassFail";

interface Tool {
  slNumber: string;
  nomenclature: string;
  make: string;
  model: string;
  SrNo: string;
  range: string;
  calibrationCertificateNo: string;
  calibrationValidTill: string;
}

interface Note {
  slNo: string;
  text: string;
}

/** Saved meas column labels, or defaults when missing / empty (empty [] is truthy and must not win). */
const resolveMeasHeaders = (
  saved: unknown,
  columnCount: number,
  defaultLabel = "Meas"
): string[] => {
  const fromSaved = Array.isArray(saved)
    ? saved.map((h) => String(h ?? "").trim()).filter(Boolean)
    : [];
  if (fromSaved.length > 0) return fromSaved;
  const count = Math.max(columnCount, 3);
  return Array.from({ length: count }, (_, i) => `${defaultLabel} ${i + 1}`);
};

interface ReportData {
  customerName?: string;
  address?: string;
  city?: string;
  hospitalName?: string;
  fullAddress?: string;
  leadOwner?: any;
  manufacturerName?: string;
  leadOwnerType?: string;
  leadOwnerRole?: string;
  leadOwnerName?: string;
  srfNumber?: string;
  srfDate?: any;
  reportULRNumber?: string;
  testReportNumber?: string;
  issueDate?: any;
  nomenclature?: string;
  make?: string;
  model?: string;
  slNumber?: string;
  condition?: string;
  testingProcedureNumber?: string;
  engineerNameRPId?: string;
  rpId?: string;
  testDate?: any;
  testDueDate?: string;
  location?: string;
  temperature?: string;
  humidity?: string;
  toolsUsed?: Tool[];
  qrCode?: string;
  engineerId?: string;
  reportStatus?: string;
  notes?: Note[];
  category?: string;
  authorizedSignatoryName?: string;
  authorizedSignatorySignature?: string;
  // All OPG Tests
  AccuracyOfIrradiationTimeOPG?: any;
  AccuracyOfOperatingPotentialOPG?: any;
  OutputConsistencyForOPG?: any;
  LinearityOfMaLoadingOPG?: any;
  RadiationLeakageTestOPG?: any;
  RadiationProtectionSurveyOPG?: any;
}

const defaultNotes: Note[] = [
  { slNo: "5.1", text: "The Test Report relates only to the above item only." },
  { slNo: "5.2", text: "Publication or reproduction of this Certificate in any form other than by complete set of the whole report & in the language written, is not permitted without the written consent of ABPL." },
  { slNo: "5.3", text: "Corrections/erasing invalidates the Test Report." },
  { slNo: "5.4", text: "Referred standard for Testing: AERB Test Protocol 2016 - AERB/RF-MED/SC-3 (Rev. 2) Quality Assurance Formats." },
  { slNo: "5.5", text: "Any error in this Report should be brought to our knowledge within 30 days from the date of this report." },
  { slNo: "5.6", text: "Results reported are valid at the time of and under the stated conditions of measurements." },
  { slNo: "5.7", text: "Name, Address & Contact detail is provided by Customer." },
];

interface ViewServiceReportOPGProps extends EmbeddedViewReportPdfProps {}

const ViewServiceReportOPG: React.FC<ViewServiceReportOPGProps> = ({
  serviceIdProp,
  embedded = false,
  refreshKey = 0,
  onReportLoaded,
  autoSavePdfToken = 0,
  onPdfSaveComplete,
  saveReportPdf = saveReportPdfForOPG,
  pdfFilenamePrefix = "OPG",
}) => {
  const [searchParams] = useSearchParams();
  const serviceId = serviceIdProp || searchParams.get("serviceId");
  const reportContentId = getEmbeddedReportContentId(embedded);

  const [loading, setLoading] = useState(true);
  const [report, setReport] = useState<ReportData | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [testData, setTestData] = useState<any>({});

  const firstNonEmptyString = (...values: any[]): string | undefined => {
    for (const value of values) {
      if (value === undefined || value === null) continue;
      const text = String(value).trim();
      if (text && text.toLowerCase() !== "n/a" && text.toLowerCase() !== "na") return text;
    }
    return undefined;
  };

  const pickUlrFromObject = (obj: any): string | undefined => {
    if (!obj || typeof obj !== "object") return undefined;
    return firstNonEmptyString(
      obj.reportULRNumber,
      obj.reportUlrNumber,
      obj.ulrNumber,
      obj.ULRNumber,
      obj.ulrNo,
      obj.ULRNo,
      obj.ulr,
      obj.ULR,
      obj.qaTestReportULRNo
    );
  };

  const pickUlrFromQaTests = (qaTests: any): string | undefined => {
    if (!Array.isArray(qaTests)) return undefined;
    for (const test of qaTests) {
      const ulr = pickUlrFromObject(test);
      if (ulr) return ulr;
    }
    return undefined;
  };

  useEffect(() => {
    const fetchReport = async () => {
      if (!serviceId) {
        setNotFound(true);
        setLoading(false);
        return;
      }

      try {
        if (!embedded || !report) {
          setLoading(true);
        } else if (embedded) {
          setIsRefreshing(true);
        }
        const [response, detailsResponse, toolsRes] = await Promise.all([
          getReportHeaderForOPG(serviceId),
          getDetails(serviceId).catch(() => null),
          getTools(serviceId).catch(() => null),
        ]);
        const toolMatchesMachine = (tool: any, machineType: string): boolean => {
          const machines = tool?.applicableMachines;
          if (!Array.isArray(machines) || machines.length === 0) return false;
          const mt = String(machineType || "").trim().toLowerCase();
          return machines.some((m: any) => String(m).trim().toLowerCase() === mt);
        };
        const normalizeTools = (raw: any): Tool[] => {
          if (!Array.isArray(raw)) return [];
          return raw.map((tool: any, index: number) => ({
            slNumber: String(tool?.slNumber || index + 1),
            nomenclature: tool?.nomenclature || "-",
            make: tool?.make || tool?.manufacturer || "-",
            model: tool?.model || "-",
            SrNo: tool?.SrNo || tool?.srNo || tool?.serialNumber || "-",
            range: tool?.range || "-",
            calibrationCertificateNo:
              tool?.calibrationCertificateNo || tool?.certificateNo || tool?.certificateNumber || "-",
            calibrationValidTill: tool?.calibrationValidTill || tool?.validTill || "",
          }));
        };
        const mergeTools = (primary: Tool[], secondary: Tool[]): Tool[] => {
          const seen = new Set<string>();
          const merged: Tool[] = [];
          const addUnique = (tool: Tool) => {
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
        const reportData =
          response?.data?.data ||
          (response?.exists ? response?.data : null) ||
          (response?.success && response?.data ? response.data : null) ||
          (response?.data && typeof response.data === "object" ? response.data : null);

        if (reportData) {
          const data = reportData;
          const headerTools = normalizeTools(
            data.toolsUsed || data.tools || data.standards || data.toolsAssigned
          );
          const dd = detailsResponse?.data?.data || detailsResponse?.data || {};
          const machineType = String(dd?.machineType || data?.machineType || data?.nomenclature || "").trim();
          const engineerId =
            dd?.engineerAssigned?._id ||
            dd?.engineerAssigned?.id ||
            (typeof dd?.engineerAssigned === "string" ? dd.engineerAssigned : "");
          const machineToolsRes = engineerId
            ? await getAssignedToolsForEngineerByMachine(String(engineerId), machineType).catch(() => null)
            : null;
          const assignedTools = normalizeTools(
            (toolsRes?.data?.toolsAssigned || toolsRes?.data?.data?.toolsAssigned || [])
              .filter((t: any) => toolMatchesMachine(t, machineType))
          );
          const machineTools = normalizeTools(
            (machineToolsRes?.data?.toolsAssigned || machineToolsRes?.toolsAssigned || [])
              .filter((t: any) => toolMatchesMachine(t, machineType))
          );
          const liveTools = mergeTools(machineTools, assignedTools);
          const toolKeyOf = (t: Tool) =>
            [t.nomenclature, t.make, t.model, t.SrNo, t.calibrationCertificateNo]
              .map((s) => String(s || "").toLowerCase().trim())
              .join("|");
          const allowedKeys = new Set(liveTools.map(toolKeyOf));
          const filteredHeaderTools =
            allowedKeys.size > 0 ? headerTools.filter((t) => allowedKeys.has(toolKeyOf(t))) : headerTools;
          const mergedTools = mergeTools(filteredHeaderTools, liveTools);
          const detailsData = detailsResponse?.data?.data || detailsResponse?.data || {};
          const detailsFirstQaTest = Array.isArray(detailsData?.qaTests) ? detailsData.qaTests[0] : null;
          const qaTestDateStr = (() => {
            const src = detailsFirstQaTest?.qatestSubmittedAt || detailsFirstQaTest?.createdAt;
            if (!src) return "";
            try {
              return new Date(src).toISOString().split("T")[0];
            } catch {
              return "";
            }
          })();
          const srfKey = data?.srfNumber || detailsData?.srfNumber || "";
          const cachedOrderBySrfRaw = srfKey ? localStorage.getItem(`order-basic-by-srf-${srfKey}`) : null;
          const cachedOrderBySrf = cachedOrderBySrfRaw ? JSON.parse(cachedOrderBySrfRaw) : {};
          const detailsLeadOwner =
            detailsData?.leadOwner ||
            detailsData?.leadowner ||
            cachedOrderBySrf?.leadOwner ||
            null;
          const detailsLeadOwnerRole = String(
            detailsData?.leadOwnerType ||
            detailsData?.leadOwnerRole ||
            cachedOrderBySrf?.leadOwner?.role ||
            detailsLeadOwner?.role ||
            ""
          ).trim();
          const detailsLeadOwnerName = String(
            detailsData?.manufacturerName ||
            cachedOrderBySrf?.manufacturerName ||
            detailsLeadOwner?.name ||
            ""
          ).trim();
          const resolvedUlr = firstNonEmptyString(
            pickUlrFromObject(data),
            pickUlrFromObject(detailsData),
            pickUlrFromQaTests(detailsData?.qaTests),
            "N/A"
          );


          setNotFound(false);


          setReport({
            customerName: data.customerName || "N/A",
            address: data.address || "N/A",
            city: data.city || detailsData?.city || "",
            hospitalName: data.hospitalName || detailsData?.hospitalName || cachedOrderBySrf?.hospitalName || "",
            fullAddress: data.fullAddress || detailsData?.fullAddress || cachedOrderBySrf?.fullAddress || "",
            leadOwner: data.leadOwner || data.leadowner || detailsLeadOwner || "",
            manufacturerName: data.manufacturerName || detailsData?.manufacturerName || cachedOrderBySrf?.manufacturerName || "",
            leadOwnerType: data.leadOwnerType || data.leadownerType || detailsLeadOwnerRole || "",
            leadOwnerRole: data.leadOwnerRole || data.leadownerRole || detailsLeadOwnerRole || "",
            leadOwnerName: data.leadOwnerName || detailsLeadOwnerName || "",
            srfNumber: data.srfNumber || "N/A",
            srfDate: data.srfDate || data.testDate || qaTestDateStr,
            reportULRNumber: resolvedUlr || "N/A",
            testReportNumber: data.testReportNumber || "N/A",
            issueDate: data.issueDate || "",
            nomenclature: data.nomenclature || "OPG",
            make: data.make || "N/A",
            model: data.model || "N/A",
            slNumber: data.slNumber || "N/A",
            condition: data.condition || "OK",
            testingProcedureNumber: data.testingProcedureNumber || "N/A",
            engineerNameRPId: data.engineerNameRPId || "N/A",
            rpId: data.rpId || "N/A",
            testDate: data.testDate || "",
            testDueDate: data.testDueDate || "",
            location: data.location || "N/A",
            temperature: data.temperature || "",
            humidity: data.humidity || "",
            toolsUsed: mergedTools,
            qrCode: data.qrCode || "",
            engineerId: String(detailsData?.engineerAssigned?._id || detailsData?.engineerAssigned?.id || ""),
            reportStatus: String(detailsFirstQaTest?.reportStatus || data.reportStatus || "pending"),

            notes: data.notes || defaultNotes,
            authorizedSignatoryName:
              (typeof data.authorizedSignatory === "object" && data.authorizedSignatory?.name) ||
              data.authorizedSignatoryName ||
              "",
            authorizedSignatorySignature:
              (typeof data.authorizedSignatory === "object" && data.authorizedSignatory?.signature) ||
              data.authorizedSignatorySignature ||
              "",
          });

          // Transform backend data structure to match ViewServiceReport expectations
          const transformOperatingPotential = (opData: any) => {
            if (!opData || typeof opData !== 'object') return null;
            // Skip if it's just an ObjectId string (not populated)
            if (typeof opData === 'string') return null;

            // Handle both cases: if measurements exists, use it; otherwise use rows if it exists
            const rows = opData.measurements || opData.rows || [];
            // Only return if we have actual data (rows or mAStations)
            if (!Array.isArray(rows) || rows.length === 0) {
              // Still return if mAStations exist (data might be structured differently)
              if (!Array.isArray(opData.mAStations) || opData.mAStations.length === 0) {
                return null;
              }
            }

            return {
              ...opData,
              rows: Array.isArray(rows) ? rows : [],
              mAStations: Array.isArray(opData.mAStations) ? opData.mAStations : [],
              toleranceSign:
                opData.tolerance?.sign ||
                opData.tolerance?.type ||
                opData.toleranceSign ||
                "±",
              toleranceValue:
                opData.tolerance?.value != null && opData.tolerance?.value !== ""
                  ? String(opData.tolerance.value)
                  : opData.toleranceValue != null && opData.toleranceValue !== ""
                    ? String(opData.toleranceValue)
                    : "2.0",
            };
          };

          const transformIrradiationTime = (itData: any) => {
            if (!itData || typeof itData !== 'object') return null;
            if (typeof itData === 'string') return null;
            const irradiationTimes = Array.isArray(itData.irradiationTimes) ? itData.irradiationTimes : (Array.isArray(itData.table2Rows) ? itData.table2Rows : []);
            if (!irradiationTimes || irradiationTimes.length === 0) return null;
            return {
              ...itData,
              irradiationTimes,
              testConditions: itData.testConditions || itData.table1Row || {},
              tolerance: itData.tolerance || { operator: "<=", value: "5" },
            };
          };

          const transformOutputConsistency = (ocData: any) => {
            if (!ocData || typeof ocData !== 'object') return null;
            if (typeof ocData === 'string') return null;
            const outputRows = Array.isArray(ocData.outputRows) ? ocData.outputRows :
              (Array.isArray(ocData.measurements) ? ocData.measurements : []);
            if (outputRows.length === 0) return null;
            const toleranceOperator = ocData.toleranceOperator || "<=";
            const toleranceValue = parseFloat(ocData.tolerance || "0.05");
            const maxMeas = outputRows.reduce(
              (max: number, row: any) =>
                Math.max(max, Array.isArray(row.outputs) ? row.outputs.length : 0),
              0
            );
            const measurementHeaders = resolveMeasHeaders(ocData.measurementHeaders, maxMeas, "Meas");
            return {
              ...ocData,
              outputRows: outputRows.map((r: any) => ({
                ...r,
                kv: r.kv ?? r.kvp ?? "-",
                mas: r.mas ?? r.mAs ?? "-",
                remark: r.remark ?? r.remarks ?? "",
              })),
              measurementHeaders,
              ffd: ocData.ffd || "",
              toleranceOperator,
              toleranceValue,
            };
          };

          const transformLinearity = (linData: any) => {
            if (!linData || typeof linData !== 'object') return null;
            if (typeof linData === 'string') return null;
            // Backend returns table2, but we normalize to table2Rows
            const table2Rows = Array.isArray(linData.table2Rows) ? linData.table2Rows : (Array.isArray(linData.table2) ? linData.table2 : []);
            if (table2Rows.length === 0) return null;
            const maxMeas = table2Rows.reduce(
              (max: number, row: any) =>
                Math.max(max, Array.isArray(row.measuredOutputs) ? row.measuredOutputs.length : 0),
              0
            );
            const measurementHeaders = resolveMeasHeaders(
              linData.measHeaders ?? linData.measurementHeaders,
              maxMeas,
              "Meas"
            );
            return {
              ...linData,
              table2Rows,
              table1: linData.table1 || linData.exposureCondition || {},
              measurementHeaders,
              measHeaders: measurementHeaders,
            };
          };

          const transformRadiationLeakage = (rlData: any) => {
            if (!rlData || typeof rlData !== 'object') return null;
            if (typeof rlData === 'string') return null;

            // Transform API leakageMeasurements / leakageRows into normalized rows
            const sourceLeakageMeasurements = rlData.leakageMeasurements || rlData.leakageRows || [];
            const toleranceValue = parseFloat(rlData.toleranceValue || "1");
            const toleranceOperator = rlData.toleranceOperator || "<=";

            const leakageRows = Array.isArray(sourceLeakageMeasurements) ? sourceLeakageMeasurements.map((measurement: any) => {
              // Calculate max if not provided
              let maxValue = measurement.max;
              if (!maxValue || maxValue === "" || maxValue === "-") {
                const values = [
                  measurement.left,
                  measurement.right,
                  measurement.front || measurement.top,
                  measurement.back || measurement.up
                ]
                  .map((v: any) => parseFloat(v) || 0)
                  .filter((v: number) => v > 0);
                maxValue = values.length > 0 ? Math.max(...values).toFixed(3) : "-";
              } else {
                maxValue = String(maxValue);
              }

              // Calculate remark if not provided
              let remark = measurement.remark || measurement.remarks || "";
              if (!remark || remark === "" || remark === "-") {
                const maxNum = parseFloat(maxValue);
                if (!isNaN(maxNum) && !isNaN(toleranceValue) && toleranceValue > 0) {
                  const maxExposureLevelMR = (measurement.unit === 'mGy/h' || !measurement.unit) ? maxNum * 114 : maxNum;
                  const workloadVal = parseFloat(rlData.workload || "0");
                  const maVal = parseFloat(rlData.settings?.[0]?.ma || rlData.measurementSettings?.[0]?.ma || "1");

                  // Formula: (workload * maxExposureLevelMR) / (60 * maVal) / 114
                  const calculatedMGyResult = (workloadVal > 0 && maVal > 0) ? (workloadVal * maxExposureLevelMR) / (60 * maVal) / 114 : 0;

                  if (toleranceOperator === "<=" || toleranceOperator === "less than or equal to") {
                    remark = calculatedMGyResult <= toleranceValue ? "Pass" : "Fail";
                  } else if (toleranceOperator === ">=" || toleranceOperator === "greater than or equal to") {
                    remark = calculatedMGyResult >= toleranceValue ? "Pass" : "Fail";
                  } else if (toleranceOperator === "<" || toleranceOperator === "less than") {
                    remark = calculatedMGyResult < toleranceValue ? "Pass" : "Fail";
                  } else if (toleranceOperator === ">" || toleranceOperator === "greater than") {
                    remark = calculatedMGyResult > toleranceValue ? "Pass" : "Fail";
                  } else if (toleranceOperator === "=" || toleranceOperator === "equal to") {
                    remark = Math.abs(calculatedMGyResult - toleranceValue) < 0.001 ? "Pass" : "Fail";
                  } else {
                    remark = "-";
                  }
                } else {
                  remark = "-";
                }
              }

              const fmt = (v: any) => {
                if (v === 0) return "0";
                if (v == null || v === "" || v === "-") return "-";
                return String(v);
              };
              return {
                location: measurement.location ?? "-",
                left: fmt(measurement.left),
                right: fmt(measurement.right),
                front: fmt(measurement.front ?? measurement.top),
                top: fmt(measurement.top),
                back: fmt(measurement.back ?? measurement.up),
                max: maxValue,
                unit: measurement.unit || "mGy/h",
                remark: remark,
              };
            }) : [];

            if (leakageRows.length === 0) return null;

            // Handle settings - could be array or single object
            let settingsArray = [];
            if (Array.isArray(rlData.settings) && rlData.settings.length > 0) {
              settingsArray = rlData.settings;
            } else if (Array.isArray(rlData.measurementSettings) && rlData.measurementSettings.length > 0) {
              settingsArray = rlData.measurementSettings.map((s: any) => ({
                ffd: s.ffd || s.fdd || "",
                kvp: s.kv || s.kvp || "",
                ma: s.ma || "",
                time: (s.time != null) ? String(s.time) : "",
              }));
            } else if (rlData.settings && typeof rlData.settings === 'object') {
              settingsArray = [rlData.settings];
            } else if (rlData.ffd || rlData.fdd || rlData.kvp || rlData.ma || rlData.time) {
              // Fallback: create settings array from top-level fields
              settingsArray = [{
                ffd: rlData.ffd || rlData.fdd || "",
                kvp: rlData.kvp || rlData.kv || "",
                ma: rlData.ma || "",
                time: rlData.time || "",
              }];
            }

            // Calculate overall max result if missing
            let maxLeakageResult = rlData.maxLeakageResult;
            let maxRadiationLeakage = rlData.maxRadiationLeakage;

            const hasResult = (val: any) => val != null && val !== "" && val !== "-";

            if (!hasResult(maxRadiationLeakage) && leakageRows.length > 0) {
              const workloadVal = parseFloat(rlData.workload);
              const maVal = parseFloat(settingsArray[0]?.ma);

              if (!isNaN(workloadVal) && !isNaN(maVal) && maVal > 0) {
                const maxRowMaxMR = Math.max(...leakageRows.map((r: any) => {
                  const val = parseFloat(r.max) || 0;
                  return r.unit === 'mGy/h' ? val * 114 : val;
                }));
                const resultMR = (workloadVal * maxRowMaxMR) / (60 * maVal);
                maxLeakageResult = resultMR.toFixed(3);
                maxRadiationLeakage = (resultMR / 114).toFixed(4);
              }
            }

            const s0 = settingsArray[0] || {};
            const leakageMeasurements = leakageRows.map((r: any) => ({
              location: r.location,
              left: r.left,
              right: r.right,
              front: r.front,
              back: r.back,
              top: r.top != null && r.top !== "" && r.top !== "-" ? r.top : "-",
              max: r.max,
              unit: r.unit || "mGy/h",
              remark: r.remark,
            }));

            return {
              ...rlData,
              leakageRows,
              leakageMeasurements,
              settings: settingsArray,
              fcd: rlData.fcd || s0.fdd || s0.ffd || "",
              kv: s0.kvp || s0.kv || rlData.kv || rlData.kvp || "",
              ma: s0.ma || rlData.ma || "",
              time: s0.time != null ? String(s0.time) : rlData.time != null ? String(rlData.time) : "",
              workloadUnit: rlData.workloadUnit || "mA in one hour",
              toleranceValue: rlData.toleranceValue != null && rlData.toleranceValue !== "" ? String(rlData.toleranceValue) : "1",
              maxLeakageResult: hasResult(maxLeakageResult) ? String(maxLeakageResult) : "-",
              maxRadiationLeakage: hasResult(maxRadiationLeakage) ? String(maxRadiationLeakage) : "-",
              workload: rlData.workload != null ? String(rlData.workload) : "-",
            };
          };

          const transformRadiationSurvey = (rsData: any) => {
            if (!rsData || typeof rsData !== 'object') return null;
            if (typeof rsData === 'string') return null;
            const locations = Array.isArray(rsData.locations) ? rsData.locations : [];
            const hasMeta = !!(
              rsData.surveyDate ||
              rsData.hasValidCalibration ||
              rsData.appliedCurrent ||
              rsData.appliedVoltage ||
              rsData.exposureTime ||
              rsData.workload
            );
            if (locations.length === 0 && !hasMeta) return null;
            return {
              ...rsData,
              locations,
            };
          };

          const radiationProtectionSurvey = transformRadiationSurvey(data.RadiationProtectionSurveyOPG);

          setTestData({
            irradiationTime: transformIrradiationTime(data.AccuracyOfIrradiationTimeOPG),
            operatingPotential: transformOperatingPotential(data.AccuracyOfOperatingPotentialOPG),
            outputConsistency: transformOutputConsistency(data.OutputConsistencyForOPG),
            linearityOfMaLoading: transformLinearity(data.LinearityOfMaLoadingOPG),
            radiationLeakage: transformRadiationLeakage(data.RadiationLeakageTestOPG),
            radiationSurvey: radiationProtectionSurvey,
            radiationProtectionSurvey,
          });
          onReportLoaded?.();
        } else {
          setNotFound(true);
        }
      } catch (err) {
        console.error("Failed to load OPG report:", err);
        setNotFound(true);
      } finally {
        setLoading(false);
        setIsRefreshing(false);
      }
    };

    fetchReport();
  }, [serviceId, refreshKey]);

  const formatDate = (dateStr: string) => (!dateStr ? "-" : new Date(dateStr).toLocaleDateString("en-GB"));
  useEmbeddedReportPdfAutoSave({
    embedded,
    autoSavePdfToken,
    serviceId,
    report,
    loading,
    isRefreshing,
    reportContentId,
    pdfFilenamePrefix,
    saveReportPdf,
    onPdfSaveComplete,
  });


  const downloadPDF = async () => {
    try {
      if (!serviceId || !report) return;
      await saveGeneratedReportPdfToDb({
        serviceId,
        reportContentId,
        testReportNumber: report.testReportNumber,
        pdfFilenamePrefix,
        saveReportPdf,
      });
    } catch (error) {
      console.error("PDF Error:", error);
      alert("Failed to generate PDF. Please try again.");
    }
  };
  if (!embedded) {
    if (loading) return <div className="min-h-screen flex items-center justify-center text-2xl font-semibold">Loading OPG Report...</div>;
    if (notFound || !report) {
    return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center">
    <div className="bg-white p-10 rounded-lg shadow-xl text-center">
    <h2 className="text-2xl font-bold text-red-600 mb-4">Report Not Found</h2>
    <p>Please save the OPG report header first.</p>
    <button onClick={() => window.history.back()} className="mt-6 px-8 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700">
    Go Back
    </button>
    </div>
    </div>
    );
    }
  } else if (!report || isRefreshing) {
    return null;
  }

  const toolsArray = report.toolsUsed || [];
  const notesArray = report.notes && report.notes.length > 0 ? report.notes : defaultNotes;
  const leadOwnerRole = String(
    report?.leadOwnerType ||
    report?.leadOwnerRole ||
    report?.leadOwner?.role ||
    report?.leadOwner?.leadOwnerType ||
    report?.leadOwner || ""
  ).trim().toLowerCase();
  const leadOwnerName = String(
    report?.leadOwner?.name ||
    report?.leadOwner?.fullName ||
    report?.leadOwner?.companyName ||
    report?.leadOwner || ""
  ).trim();
  const isManufacturerLeadOwner =
    leadOwnerRole === "manufacturer" ||
    leadOwnerName.toLowerCase() === "manufacturer" ||
    !!String(report?.manufacturerName || "").trim();
  const manufacturerDisplayName =
    report?.manufacturerName ||
    report?.leadOwnerName ||
    report?.leadOwner?.name ||
    report?.leadOwner?.fullName ||
    report?.leadOwner?.companyName ||
    "-";
  const testingSiteName = report?.hospitalName || report?.customerName || "-";
  const testingSiteAddress = report?.fullAddress || report?.address || "-";
  const todayDate = formatDate(new Date().toISOString());
  const extractCity = (raw: string) => {
    if (!raw || raw === "N/A") return "";
    const parts = raw.split(",").map(p => p.trim()).filter(Boolean);
    if (parts.length === 0) return "";
    const alphaParts = parts.filter(p => /[A-Za-z]/.test(p) && !/^\d{6}$/.test(p.replace(/\s+/g, "")));
    if (alphaParts.length === 0) return "";
    const stateOrCountry = /^(india|bharat|uttar pradesh|up|delhi|new delhi|haryana|maharashtra|karnataka|tamil nadu|kerala|gujarat|rajasthan|punjab|bihar|west bengal|telangana|andhra pradesh|odisha|jharkhand|chhattisgarh|madhya pradesh|goa|assam|jammu and kashmir|ladakh|himachal pradesh|uttarakhand|manipur|meghalaya|mizoram|nagaland|sikkim|tripura|arunachal pradesh)$/i;
    const city = [...alphaParts].reverse().find(p => !stateOrCountry.test(p));
    return city || alphaParts[alphaParts.length - 1];
  };
  const customerCity = extractCity(report?.location || "") || extractCity(report?.address || "") || "-";
  const placeValue = report?.city && String(report.city).trim() !== "" ? String(report.city).trim() : customerCity;
  const ReportPage: React.FC<{ isLast?: boolean; children: React.ReactNode }> = ({ isLast, children }) => (
    <div
      className={`bg-white shadow-2xl print:shadow-none ${isLast ? "report-pdf-last-page-shell" : "report-pdf-page-shell"}`}
      style={{
        pageBreakAfter: isLast ? "auto" : "always",
        display: "flex",
        flexDirection: "column",
        width: "210mm",
        boxSizing: "border-box",
        minHeight: "297mm",
        margin: "20px auto",
        padding: "15mm 20mm",
      }}
    >
      <ReportPdfPageHeader report={report as any} formatDate={formatDate} />
      <div style={{ flex: 1, display: "flex", flexDirection: "column", width: "100%" }}>
        {children}
      </div>
      {isLast ? (
        <ReportPdfPageFooterEnd todayDate={todayDate} customerCity={placeValue} />
      ) : (
        <ReportPdfPageFooter todayDate={todayDate} customerCity={placeValue} />
      )}
    </div>
  );
  const SectionTitle = ({ title }: { title: string }) => (
    <h2 className="font-bold mb-1 text-[12px]">{title}</h2>
  );

  const cellStyle = (extra?: React.CSSProperties): React.CSSProperties => ({
    padding: "4px 6px",
    fontSize: "11px",
    lineHeight: "1.3",
    minHeight: "0",
    height: "auto",
    borderColor: "#000",
    textAlign: "center",
    verticalAlign: "middle",
    fontWeight: 400,
    boxSizing: "border-box",
    ...extra,
  });

  const tableStyle: React.CSSProperties = {
    fontSize: "11px",
    tableLayout: "fixed",
    borderCollapse: "collapse",
    borderSpacing: "0",
    width: "100%",
    border: "0.1px solid #666",
    textAlign: "center",
  };

  const radiationProtectionSurveyView = testData.radiationProtectionSurvey || testData.radiationSurvey;
  const nextDetailedSectionNumber = (() => {
    let sectionNumber = 1;
    return () => sectionNumber++;
  })();

  const hasIrradiationTime = !!(testData.irradiationTime?.irradiationTimes?.length > 0);
  const hasOperatingPotential = !!(
    testData.operatingPotential?.rows?.length > 0 || testData.operatingPotential?.totalFiltration
  );
  const hasLinearity = !!(testData.linearityOfMaLoading?.table2Rows?.length > 0);
  const hasOutputConsistency = !!(testData.outputConsistency?.outputRows?.length > 0);
  const hasRadiationLeakage = !!(
    testData.radiationLeakage &&
    (testData.radiationLeakage.leakageMeasurements?.length > 0 || testData.radiationLeakage.fcd)
  );
  const hasSurvey = !!radiationProtectionSurveyView;
  const hasAnyDetailed =
    hasIrradiationTime ||
    hasOperatingPotential ||
    hasLinearity ||
    hasOutputConsistency ||
    hasRadiationLeakage ||
    hasSurvey;

  return (
    <>
      {/* Floating Buttons */}
      {!embedded && (

        <div className="fixed bottom-8 right-8 print:hidden z-50 flex flex-col gap-4">
        <button onClick={downloadPDF} className="download-pdf-btn bg-green-600 hover:bg-green-700 text-white font-bold text-xl py-5 px-12 rounded-xl shadow-2xl">
          Download PDF
        </button>
      </div>
      )}

      <div id={reportContentId} className="fixed-report-pdf">
        {/* PAGE 1 - MAIN REPORT */}
        <ReportPage>
          <h1 className="text-center font-bold underline mb-2" style={{ fontSize: "15px" }}>
            QA TEST REPORT FOR OPG
          </h1>
          <p className="text-center italic mb-4" style={{ fontSize: "9px" }}>
            (Periodic Quality Assurance shall be carried out at least once in five years as per AERB guidelines)
          </p>
          <section className="mb-3 text-[10px]">
            <SectionTitle title="1. Customer Details" />
            <div className="space-y-[2px]">
              {[
                ...(isManufacturerLeadOwner ? [["Name of the customer", manufacturerDisplayName]] : []),
                ["Name of the testing site", testingSiteName],
                ["Address of the testing site", testingSiteAddress],
              ].map(([label, value], index) => (
                <div key={String(label)} className="flex">
                  <div className="w-6 text-right pr-1 font-semibold">1.{index + 1}</div>
                  <div className="w-64 font-semibold">{label}</div>
                  <div className="px-1 font-semibold">:</div>
                  <div className="flex-1 break-words">{value}</div>
                </div>
              ))}
            </div>
          </section>
          <section className="mb-3 text-[10px]">
            <SectionTitle title="2. Customer Reference" />
            <div className="space-y-1">
              <div className="flex">
                <div className="w-6 text-right pr-1">2.1</div>
                <div className="w-64">SRF No.</div>
                <div className="px-1">:</div>
                <div className="flex-1">{report.srfNumber}</div>
                <div className="w-20">SRF Date</div>
                <div className="px-1">:</div>
                <div className="w-28">{formatDate(report.srfDate || "")}</div>
              </div>
              <div className="flex">
                <div className="w-6 text-right pr-1">2.2</div>
                <div className="w-64">Test Report No.</div>
                <div className="px-1">:</div>
                <div className="flex-1">{report.testReportNumber}</div>
                <div className="w-20">Issue Date</div>
                <div className="px-1">:</div>
                <div className="w-28">{formatDate(report.issueDate || "")}</div>
              </div>
            </div>
          </section>
          <section className="mb-3 text-[10px]">
            <SectionTitle title="3. Details Of Device Under Test" />
            <div className="space-y-[2px]">
              {[
                ["Nomenclature / Type of equipment", report.nomenclature],
                ["Make", report.make || "-"],
                ["Model", report.model],
                ["Sl. No.", report.slNumber],
                ...(report.category && report.category !== "N/A" && report.category !== "-" ? [["Category", report.category]] : []),
                ["Condition of Test Item", report.condition || "-"],
                ["Testing Procedure No.", report.testingProcedureNumber || "-"],
                ["Engineer’s Name", report.engineerNameRPId || "-"],
                ["RP ID", report.rpId || "-"],
                ["QA Test Date", formatDate(report.testDate || "")],
                ["QA Test Due Date", formatDate(report.testDueDate || "")],
                ["Testing done at Location", report.location],
                ["Temperature (°C)", report.temperature || "-"],
                ["Humidity in RH (%)", report.humidity || "-"],
              ].map(([label, value], index) => (
                <div key={String(label)} className="flex">
                  <div className="w-6 text-right pr-1">3.{index + 1}</div>
                  <div className="w-64">{label}</div>
                  <div className="px-1">:</div>
                  <div className="flex-1 break-words">{value || "-"}</div>
                </div>
              ))}
            </div>
          </section>
          <section className="mb-3">
            <h2 className="font-bold mb-4" style={{ fontSize: "12px" }}>4. Standards / Tools Used</h2>
            <table className="compact-table" style={{ fontSize: "11px", tableLayout: "fixed", borderCollapse: "collapse", borderSpacing: "0", width: "100%", border: "0.1px solid #666", textAlign: "center" }}>
              <thead>
                <tr>
                  {["Sl No.", "Nomenclature", "Make", "Model", "Sr. No.", "Certificate No.", "Valid Till"].map((h, i) => (
                    <th key={h} style={{ fontWeight: 700, border: "0.1px solid #666", fontSize: "9px", lineHeight: "1.2", whiteSpace: "normal", wordBreak: "break-word", overflowWrap: "anywhere", padding: "3px 4px", width: ["6%", "20%", "12%", "12%", "12%", "18%", "20%"][i] }}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {toolsArray.length > 0 ? (
                  toolsArray.map((tool, i) => (
                    <tr key={i}>
                      <td style={{ border: "0.1px solid #666", fontSize: "11px", lineHeight: "1.3", padding: "4px 6px 4px 6px", wordBreak: "break-word", overflowWrap: "anywhere" }}>{i + 1}</td>
                      <td style={{ border: "0.1px solid #666", fontSize: "11px", lineHeight: "1.3", padding: "4px 6px 4px 6px", wordBreak: "break-word", overflowWrap: "anywhere" }}>{tool.nomenclature}</td>
                      <td style={{ border: "0.1px solid #666", fontSize: "11px", lineHeight: "1.3", padding: "4px 6px 4px 6px", wordBreak: "break-word", overflowWrap: "anywhere" }}>{tool.make || "-"}</td>
                      <td style={{ border: "0.1px solid #666", fontSize: "11px", lineHeight: "1.3", padding: "4px 6px 4px 6px", wordBreak: "break-word", overflowWrap: "anywhere" }}>{tool.model || "-"}</td>
                      <td style={{ border: "0.1px solid #666", fontSize: "11px", lineHeight: "1.3", padding: "4px 6px 4px 6px", wordBreak: "break-word", overflowWrap: "anywhere" }}>{tool.SrNo}</td>
                 
                      <td style={{ border: "0.1px solid #666", fontSize: "11px", lineHeight: "1.3", padding: "4px 6px 4px 6px", wordBreak: "break-word", overflowWrap: "anywhere" }}>{tool.calibrationCertificateNo}</td>
                      <td style={{ border: "0.1px solid #666", fontSize: "11px", lineHeight: "1.3", padding: "4px 6px 4px 6px", wordBreak: "break-word", overflowWrap: "anywhere" }}>{formatDate(tool.calibrationValidTill)}</td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={7} style={{ border: "0.1px solid #666", fontSize: "11px", lineHeight: "1.3", padding: "4px 6px 4px 6px" }}>No tools recorded</td>
                  </tr>
                )}
              </tbody>
            </table>
          </section>
          <div style={{ marginTop: "auto" }}>
            <ReportPdfPageNoteQR report={report as any} />
          </div>
        </ReportPage>

        {/* PAGE 2+ - SUMMARY TABLE */}
        <ReportPage>
          <div style={{ width: "100%", flex: 1 }}>
            <MainTestTableForOPG testData={testData} />
          </div>
        </ReportPage>
        {/* PAGE 3 - DETAILED TEST RESULTS (PART 1) - Irradiation Time + Operating Potential */}
        {(hasIrradiationTime || hasOperatingPotential) && (
        <ReportPage>
          <div style={{ width: "100%", flex: 1 }}>
            <h2 className="font-bold text-center underline mb-4" style={{ fontSize: "16px" }}>DETAILED TEST RESULTS</h2>

            {/* 1. Accuracy of Irradiation Time */}
            {testData.irradiationTime?.irradiationTimes?.length > 0 && (
              <div className="mb-8 print:mb-2 print:break-inside-avoid test-section" style={{ marginBottom: '8px' }}>
                <h3 className="text-xl font-bold mb-6 print:mb-1 print:text-sm" style={{ marginBottom: '4px', fontSize: '12px' }}>{nextDetailedSectionNumber()}. Accuracy of Irradiation Time</h3>
                {testData.irradiationTime.testConditions && (
                  <div className="mb-6 print:mb-1 bg-gray-50 p-4 print:p-1 rounded border overflow-x-auto" style={{ marginBottom: '4px', padding: '2px 4px' }}>
                    <p className="font-semibold mb-2 print:mb-0.5 print:text-xs" style={{ marginBottom: '2px', fontSize: '8px' }}>Test Conditions:</p>
                    <table className="w-full border border-black text-sm print:text-[9px]" style={{ fontSize: '11px', borderCollapse: 'collapse', borderSpacing: 0 }}>
                      <thead className="bg-gray-100">
                        <tr>
                          <th className="border border-black px-2 py-1 text-center" style={{ padding: '0px 1px' }}>FDD (cm)</th>
                          <th className="border border-black px-2 py-1 text-center" style={{ padding: '0px 1px' }}>kV</th>
                          <th className="border border-black px-2 py-1 text-center" style={{ padding: '0px 1px' }}>mA</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td className="border border-black px-2 py-1 text-center" style={{ padding: '0px 1px' }}>{testData.irradiationTime.testConditions?.fcd || "-"}</td>
                          <td className="border border-black px-2 py-1 text-center" style={{ padding: '0px 1px' }}>{testData.irradiationTime.testConditions?.kv || "-"}</td>
                          <td className="border border-black px-2 py-1 text-center" style={{ padding: '0px 1px' }}>{testData.irradiationTime.testConditions?.ma || "-"}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                )}
                <div className="overflow-x-auto mb-6 print:mb-1" style={{ marginBottom: '4px' }}>
                  <table className="w-full border-2 border-black text-sm print:text-[9px] compact-table" style={{ fontSize: '11px', tableLayout: 'fixed', borderCollapse: 'collapse', borderSpacing: '0' }}>
                    <thead className="bg-gray-100">
                      <tr>
                        <th className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>Set Time (sec)</th>
                        <th className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>Measured Time</th>
                        <th className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>% Error</th>
                        <th className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>Tolerance</th>
                        <th className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>Remarks</th>
                      </tr>
                    </thead>
                    <tbody>
                      {testData.irradiationTime.irradiationTimes.map((row: any, i: number) => {
                        const setTime = parseFloat(row.setTime);
                        const measuredTime = parseFloat(row.measuredTime);
                        const toleranceOperator = testData.irradiationTime.tolerance?.operator || "<=";
                        const toleranceValue = parseFloat(testData.irradiationTime.tolerance?.value || "5");

                        let deviation = "N/A";
                        let pass = false;

                        if (!isNaN(setTime) && !isNaN(measuredTime) && setTime > 0) {
                          deviation = ((Math.abs(measuredTime - setTime) / setTime) * 100).toFixed(2);
                          const errorVal = parseFloat(deviation);
                          switch (toleranceOperator) {
                            case "<=": pass = errorVal <= toleranceValue; break;
                            case ">=": pass = errorVal >= toleranceValue; break;
                            case "<": pass = errorVal < toleranceValue; break;
                            case ">": pass = errorVal > toleranceValue; break;
                            default: pass = errorVal <= toleranceValue;
                          }
                        }

                        return (
                          <tr key={i} className="text-center" style={{ height: 'auto', minHeight: '0', lineHeight: '1.0', padding: '0', margin: '0' }}>
                            <td className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>{row.setTime || "-"}</td>
                            <td className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>{row.measuredTime || "-"}</td>
                            <td className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>{deviation !== "N/A" ? `${deviation}%` : "-"}</td>
                            <td className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>Error {toleranceOperator} {toleranceValue}%</td>
                            <td className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}><span className={deviation !== "N/A" ? (pass ? "text-green-600 font-semibold" : "text-red-600 font-semibold") : ""}>{deviation !== "N/A" ? (pass ? "PASS" : "FAIL") : "-"}</span></td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {testData.irradiationTime.tolerance && (
                  <div className="bg-gray-50 p-4 print:p-1 rounded border" style={{ padding: '2px 4px', marginTop: '4px' }}>
                    <p className="text-sm print:text-[9px]" style={{ fontSize: '11px', margin: '2px 0' }}>
                      <strong>Tolerance:</strong> Error {testData.irradiationTime.tolerance?.operator || "<="} {testData.irradiationTime.tolerance?.value || "-"}%
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* 2. Accuracy of Operating Potential and Total Filtration */}
            {(testData.operatingPotential?.rows?.length > 0 || testData.operatingPotential?.totalFiltration) && (
              <div className="mb-8 print:mb-2 print:break-inside-avoid test-section" style={{ marginBottom: '8px' }}>
                <h3 className="text-xl font-bold mb-6 print:mb-1 print:text-sm" style={{ marginBottom: '4px', fontSize: '12px' }}>{nextDetailedSectionNumber()}. Accuracy of Operating Potential</h3>

                {testData.operatingPotential?.rows?.length > 0 && (
                  <div className="mb-6 print:mb-1" style={{ marginBottom: '4px' }}>
                    <h4 className="text-lg font-semibold mb-4 print:mb-1 print:text-xs" style={{ marginBottom: '4px', fontSize: '10px' }}>Accuracy of Operating Potential (kVp)</h4>
                    <div className="overflow-x-auto mb-6 print:mb-1" style={{ marginBottom: '4px' }}>
                      <table className="w-full border-2 border-black text-sm print:text-[9px] compact-table" style={{ fontSize: '11px', tableLayout: 'fixed', borderCollapse: 'collapse', borderSpacing: '0' }}>
                        <thead className="bg-gray-100">
                          <tr>
                            <th className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>Applied kVp</th>
                            {testData.operatingPotential.mAStations?.map((s: string) => (
                              <th key={s} className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>{s}</th>
                            ))}
                            <th className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>Average kVp</th>
                            <th className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>Remarks</th>
                          </tr>
                        </thead>
                        <tbody>
                          {testData.operatingPotential.rows.map((row: any, i: number) => (
                            <tr key={i} className="text-center" style={{ height: 'auto', minHeight: '0', lineHeight: '1.0', padding: '0', margin: '0' }}>
                              <td className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>{row.appliedKvp || "-"}</td>
                              {row.measuredValues?.map((val: string, idx: number) => (
                                <td key={idx} className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>{val || "-"}</td>
                              ))}
                              <td className="border border-black p-2 print:p-1 font-semibold text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>{row.averageKvp || "-"}</td>
                              <td className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}><span className={row.remarks === "Pass" || row.remarks === "PASS" ? "text-green-600 font-semibold" : row.remarks === "Fail" || row.remarks === "FAIL" ? "text-red-600 font-semibold" : ""}>{row.remarks || "-"}</span></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {/* Tolerance (same pattern as RadiographyFixed totalFilteration kVp tolerance) */}
                    {(testData.operatingPotential.toleranceSign ||
                      testData.operatingPotential.toleranceValue ||
                      testData.operatingPotential.tolerance) && (
                      <div className="bg-gray-50 p-4 print:p-1 rounded border" style={{ padding: '2px 4px', marginTop: '4px' }}>
                        <p className="text-sm print:text-[9px]" style={{ fontSize: '11px', margin: '2px 0' }}>
                          <strong>Tolerance:</strong>{" "}
                          {normalizePlusMinusSign(
                            testData.operatingPotential.toleranceSign ||
                            testData.operatingPotential.tolerance?.sign ||
                            testData.operatingPotential.tolerance?.type
                          )}{" "}
                          {(testData.operatingPotential.toleranceValue ||
                            testData.operatingPotential.tolerance?.value ||
                            "-")}{" "}
                          kVp
                        </p>
                      </div>
                    )}
                  </div>
                )}

                {/* Total Filtration Result */}
                {testData.operatingPotential?.totalFiltration && (() => {
                  const tf = testData.operatingPotential.totalFiltration;
                  const ft = testData.operatingPotential.filtrationTolerance || {};
                  const measuredStr = String(tf.measured ?? tf.required ?? "");
                  const { remark: filtrationRemark, requiredMmAl: requiredTol } = evaluateTotalFiltrationPassFail(
                    tf.atKvp,
                    measuredStr,
                    ft
                  );

                  return (
                    <div className="border border-black rounded" style={{ padding: '4px 6px', marginTop: '4px' }}>
                      <h4 className="font-semibold mb-2" style={{ fontSize: '11px', marginBottom: '4px' }}>{nextDetailedSectionNumber()}. Total Filtration</h4>
                      <table className="w-full border border-black text-sm compact-table" style={{ fontSize: '11px', borderCollapse: 'collapse', borderSpacing: '0' }}>
                        <tbody>
                          <tr>
                            <td className="border border-black font-medium" style={{ padding: '0px 4px', fontSize: '11px', width: '50%' }}>At kVp</td>
                            <td className="border border-black text-center" style={{ padding: '0px 4px', fontSize: '11px', width: '50%' }}>{tf.atKvp || "-"} kVp</td>
                          </tr>
                          <tr>
                            <td className="border border-black font-medium" style={{ padding: '0px 4px', fontSize: '11px' }}>Measured Total Filtration</td>
                            <td className="border border-black text-center" style={{ padding: '0px 4px', fontSize: '11px' }}>{tf.measured || "-"} mm Al</td>
                          </tr>
                          <tr>
                            <td className="border border-black font-medium" style={{ padding: '0px 4px', fontSize: '11px' }}>Required (Tolerance)</td>
                            <td className="border border-black text-center" style={{ padding: '0px 4px', fontSize: '11px' }}>
                              {!isNaN(requiredTol) ? `≥ ${requiredTol} mm Al` : "-"}
                            </td>
                          </tr>
                          <tr>
                            <td className="border border-black font-medium" style={{ padding: '0px 4px', fontSize: '11px' }}>Result</td>
                            <td className="border border-black text-center font-bold" style={{ padding: '0px 4px', fontSize: '11px' }}>
                              <span className={filtrationRemark === "PASS" ? "text-green-600" : filtrationRemark === "FAIL" ? "text-red-600" : ""}>
                                {filtrationRemark}
                              </span>
                            </td>
                          </tr>
                        </tbody>
                      </table>
                      {/* Filtration Tolerance Reference */}
                      <div style={{ marginTop: '4px', fontSize: '10px', color: '#555' }}>
                        <span className="font-semibold">Tolerance criteria: </span>
                        {ft.forKvGreaterThan70 ?? "1.5"} mm Al for kV ≤ {ft.kvThreshold1 ?? "70"} |&nbsp;
                        {ft.forKvBetween70And100 ?? "2.0"} mm Al for {ft.kvThreshold1 ?? "70"} &lt; kV ≤ {ft.kvThreshold2 ?? "100"} |&nbsp;
                        {ft.forKvGreaterThan100 ?? "2.5"} mm Al for kV &gt; {ft.kvThreshold2 ?? "100"}
                      </div>
                    </div>
                  );
                })()}

              </div>
            )}

          </div>
        </ReportPage>
        )}

        {/* PAGE 4 - DETAILED TEST RESULTS (PART 2) - Linearity */}
        {hasLinearity && (
        <ReportPage>
          <div style={{ width: "100%", flex: 1 }}>
            {/* 4. Linearity of mA / mAs Loading */}
            {testData.linearityOfMaLoading?.table2Rows?.length > 0 && (() => {
              const rows = testData.linearityOfMaLoading.table2Rows || [];
              const maxMeas = rows.reduce(
                (max: number, row: any) =>
                  Math.max(max, Array.isArray(row.measuredOutputs) ? row.measuredOutputs.length : 0),
                0
              );
              const measHeaders = resolveMeasHeaders(
                testData.linearityOfMaLoading.measHeaders ?? testData.linearityOfMaLoading.measurementHeaders,
                maxMeas,
                "Meas"
              );
              const measCount = measHeaders.length;
              const tolerance = testData.linearityOfMaLoading.tolerance || "0.1";
              const toleranceOperator = testData.linearityOfMaLoading.toleranceOperator || "<";
              const table1 = Array.isArray(testData.linearityOfMaLoading.table1)
                ? testData.linearityOfMaLoading.table1?.[0]
                : testData.linearityOfMaLoading.table1;
              const hasTime = table1?.time !== undefined && table1?.time !== null && String(table1?.time).trim() !== "";
              const timeStr = hasTime ? String(table1?.time).trim() : '';
              const timeVal = parseFloat(timeStr);
              const hasValidTime = timeStr !== '' && !isNaN(timeVal) && timeVal > 0;
              // With valid timer → mA Loading; without → mAs Loading
              const isMaLoading = hasValidTime;
              const xUnitLabel = isMaLoading ? 'mGy/(mA*s)' : 'mGy/mAs';
              const linearityHeading = isMaLoading
                ? "Linearity of mA Loading (Coefficient of Linearity)"
                : "Linearity of mAs Loading (Coefficient of Linearity)";
              const stationColumnLabel = isMaLoading ? 'mA' : 'mAs Range';

              const xResults = rows.map((row: any) => {
                const outputsArr = Array.isArray(row.measuredOutputs) ? row.measuredOutputs : [];
                const values = outputsArr.map((v: any) => parseFloat(String(v))).filter((n: number) => !isNaN(n) && n > 0);
                const avg = values.length > 0 ? values.reduce((a: number, b: number) => a + b, 0) / values.length : 0;
                const ma = parseFloat(row.ma) || 0;
                const mAs = hasValidTime && ma > 0 ? ma * timeVal : null;
                let x = 0;
                if (avg > 0 && mAs && mAs > 0) {
                  x = avg / mAs;
                } else if (avg > 0 && ma > 0) {
                  x = avg / ma;
                }
                return { avg, x, row };
              });

              const xValues = xResults.map((r: any) => r.x).filter((x: number) => x > 0);
              const xMax = xValues.length > 0 ? Math.max(...xValues) : 0;
              const xMin = xValues.length > 0 ? Math.min(...xValues) : 0;
              const col = (xMax + xMin) > 0 ? Math.abs(xMax - xMin) / (xMax + xMin) : 0;
              const tolNum = parseFloat(tolerance);
              let isPassOverall = false;
              if (col > 0 && !isNaN(tolNum)) {
                switch (toleranceOperator) {
                  case '<': isPassOverall = col < tolNum; break;
                  case '>': isPassOverall = col > tolNum; break;
                  case '<=': isPassOverall = col <= tolNum; break;
                  case '>=': isPassOverall = col >= tolNum; break;
                  case '=': isPassOverall = Math.abs(col - tolNum) < 0.0001; break;
                  default: isPassOverall = col <= tolNum;
                }
              }

              return (
              <div className="mb-8 print:mb-2 print:break-inside-avoid test-section" style={{ marginBottom: '8px' }}>
                <h3 className="text-xl font-bold mb-6 print:mb-1 print:text-sm" style={{ marginBottom: '4px', fontSize: '12px' }}>{nextDetailedSectionNumber()}. {linearityHeading}</h3>
                {(table1?.fcd != null || table1?.kv != null || (isMaLoading && table1?.time != null)) && (
                  <div className="mb-6 print:mb-1 bg-gray-50 p-4 print:p-1 rounded border overflow-x-auto" style={{ marginBottom: '4px', padding: '2px 4px' }}>
                    <p className="font-semibold mb-2 print:mb-0.5 print:text-xs" style={{ marginBottom: '2px', fontSize: '8px' }}>Test Conditions:</p>
                    <table className="w-full border border-black text-sm print:text-[9px]" style={{ fontSize: '11px', borderCollapse: 'collapse', borderSpacing: 0 }}>
                      <thead className="bg-gray-100">
                        <tr>
                          <th className="border border-black px-2 py-1 text-center" style={{ padding: '0px 1px' }}>FDD (cm)</th>
                          <th className="border border-black px-2 py-1 text-center" style={{ padding: '0px 1px' }}>kV</th>
                          {isMaLoading && (
                            <th className="border border-black px-2 py-1 text-center" style={{ padding: '0px 1px' }}>Time (s)</th>
                          )}
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td className="border border-black px-2 py-1 text-center" style={{ padding: '0px 1px' }}>{table1?.fcd || "-"}</td>
                          <td className="border border-black px-2 py-1 text-center" style={{ padding: '0px 1px' }}>{table1?.kv || "-"}</td>
                          {isMaLoading && (
                            <td className="border border-black px-2 py-1 text-center" style={{ padding: '0px 1px' }}>{table1?.time || "-"}</td>
                          )}
                        </tr>
                      </tbody>
                    </table>
                  </div>
                )}
                <div className="overflow-x-auto mb-6 print:mb-1" style={{ marginBottom: '4px' }}>
                  <table className="w-full border-2 border-black text-sm print:text-[9px] compact-table" style={{ fontSize: '11px', tableLayout: 'fixed', borderCollapse: 'collapse', borderSpacing: '0' }}>
                    <thead className="bg-gray-100">
                      <tr>
                        <th rowSpan={2} className="border border-black p-2 print:p-1 text-center align-middle" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center', verticalAlign: 'middle' }}>{stationColumnLabel}</th>
                        <th colSpan={measCount} className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>Output (mGy)</th>
                        <th rowSpan={2} className="border border-black p-2 print:p-1 text-center align-middle" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center', verticalAlign: 'middle' }}>Average</th>
                        <th rowSpan={2} className="border border-black p-2 print:p-1 text-center align-middle font-bold bg-blue-50" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center', verticalAlign: 'middle' }}>X ({xUnitLabel})</th>
                        <th rowSpan={2} className="border border-black p-2 print:p-1 text-center align-middle font-bold bg-yellow-50" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center', verticalAlign: 'middle' }}>CoL</th>
                        <th rowSpan={2} className="border border-black p-2 print:p-1 text-center align-middle font-bold bg-green-50" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center', verticalAlign: 'middle' }}>Remarks</th>
                      </tr>
                      <tr>
                        {measHeaders.map((h: string, idx: number) => (
                          <th key={idx} className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>{h || `Meas ${idx + 1}`}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {xResults.map((res: any, i: number) => (
                        <tr key={i} className="text-center" style={{ height: 'auto', minHeight: '0', lineHeight: '1.0', padding: '0', margin: '0' }}>
                          <td className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>{res.row.ma || "-"}</td>
                          {Array.from({ length: measCount }).map((_, idx) => (
                            <td key={idx} className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>
                              {res.row.measuredOutputs?.[idx] || "-"}
                            </td>
                          ))}
                          <td className="border border-black p-2 print:p-1 font-semibold text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>{res.avg > 0 ? res.avg.toFixed(4) : (res.row.average || "-")}</td>
                          <td className="border border-black p-2 print:p-1 text-center font-bold" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>{res.x > 0 ? res.x.toFixed(4) : (res.row.x || "-")}</td>
                          {i === 0 && (
                            <td rowSpan={rows.length} className="border border-black p-2 print:p-1 text-center font-bold align-middle bg-yellow-50" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center', verticalAlign: 'middle' }}>
                              {col > 0 ? col.toFixed(4) : (rows[0]?.col || "-")}
                            </td>
                          )}
                          {i === 0 && (
                            <td rowSpan={rows.length} className="border border-black p-2 print:p-1 text-center font-bold align-middle bg-green-50" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center', verticalAlign: 'middle' }}>
                              <span className={isPassOverall ? "text-green-600 font-semibold" : "text-red-600 font-semibold"}>
                                {isPassOverall ? "Pass" : col > 0 ? "Fail" : (rows[0]?.remarks || "-")}
                              </span>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="bg-gray-50 p-4 print:p-1 rounded border" style={{ padding: '2px 4px', marginTop: '4px' }}>
                  <p className="text-sm print:text-[9px]" style={{ fontSize: '11px', margin: '2px 0' }}>
                    <strong>Tolerance:</strong> Coefficient of Linearity {toleranceOperator} {tolerance}
                  </p>
                </div>
              </div>
            )})()}
          </div>
        </ReportPage>
        )}

        {/* PAGE 5 - DETAILED TEST RESULTS (PART 3) - Output Consistency */}
        {hasOutputConsistency && (
        <ReportPage>
          <div style={{ width: "100%", flex: 1 }}>
 {/* 3. Output Consistency */}
            {testData.outputConsistency?.outputRows?.length > 0 && (() => {
              const ocRows = testData.outputConsistency.outputRows || [];
              const maxMeas = ocRows.reduce(
                (max: number, row: any) =>
                  Math.max(max, Array.isArray(row.outputs) ? row.outputs.length : 0),
                0
              );
              const ocMeasHeaders = resolveMeasHeaders(
                testData.outputConsistency.measurementHeaders,
                maxMeas,
                "Meas"
              );
              return (
              <div className="mb-8 print:mb-2 print:break-inside-avoid test-section" style={{ marginBottom: '8px' }}>
                <h3 className="text-xl font-bold mb-6 print:mb-1 print:text-sm" style={{ marginBottom: '4px', fontSize: '12px' }}>{nextDetailedSectionNumber()}. Output Consistency</h3>
                {testData.outputConsistency.ffd != null && testData.outputConsistency.ffd !== "" && (
                  <div className="mb-6 print:mb-1 bg-gray-50 p-4 print:p-1 rounded border overflow-x-auto" style={{ marginBottom: '4px', padding: '2px 4px' }}>
                    <p className="font-semibold mb-2 print:mb-0.5 print:text-xs" style={{ marginBottom: '2px', fontSize: '8px' }}>Test Conditions:</p>
                    <table className="w-full border border-black text-sm print:text-[9px]" style={{ fontSize: '11px', borderCollapse: 'collapse', borderSpacing: 0, maxWidth: '200px' }}>
                      <tbody>
                        <tr>
                          <td className="border border-black px-2 py-1 text-center" style={{ padding: '0px 1px' }}>FDD (cm)</td>
                          <td className="border border-black px-2 py-1 text-center" style={{ padding: '0px 1px' }}>{testData.outputConsistency.ffd || "-"}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                )}
                <div className="overflow-x-auto mb-6 print:mb-1" style={{ marginBottom: '4px' }}>
                  <table className="w-full border-2 border-black text-sm print:text-[9px] compact-table" style={{ fontSize: '11px', tableLayout: 'fixed', borderCollapse: 'collapse', borderSpacing: '0' }}>
                    <thead className="bg-gray-100">
                      <tr>
                        <th rowSpan={2} className="border border-black p-2 print:p-1 text-center align-middle" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center', verticalAlign: 'middle' }}>Applied kV</th>
                        <th rowSpan={2} className="border border-black p-2 print:p-1 text-center align-middle" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center', verticalAlign: 'middle' }}>mAs</th>
                        <th colSpan={ocMeasHeaders.length} className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>Radiation Output mGy</th>
                        <th rowSpan={2} className="border border-black p-2 print:p-1 text-center align-middle" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center', verticalAlign: 'middle' }}>Avg. (X)</th>
                        <th rowSpan={2} className="border border-black p-2 print:p-1 text-center align-middle" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center', verticalAlign: 'middle' }}>Coefficient of Variation CoV</th>
                        <th rowSpan={2} className="border border-black p-2 print:p-1 text-center align-middle" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center', verticalAlign: 'middle' }}>Remarks</th>
                      </tr>
                      <tr>
                        {ocMeasHeaders.map((h: string, idx: number) => (
                          <th key={idx} className="border border-black p-1 print:p-0.5 text-center" style={{ padding: '0px 1px', fontSize: '11px' }}>{h || `Meas ${idx + 1}`}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {ocRows.map((row: any, i: number) => {
                        const rawOutputs = Array.isArray(row.outputs) ? row.outputs : [];
                        const outputVals = rawOutputs.map((o: any) => (o && typeof o === 'object' && 'value' in o ? o.value : o));
                        return (
                          <tr key={i} className="text-center" style={{ height: 'auto', minHeight: '0', lineHeight: '1.0', padding: '0', margin: '0' }}>
                            <td className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>{row.kv}</td>
                            <td className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>{row.mas}</td>
                            {Array.from({ length: ocMeasHeaders.length }).map((_, idx) => {
                              const val = outputVals[idx];
                              return (
                              <td key={idx} className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>{val != null && val !== "" ? String(val) : "-"}</td>
                              );
                            })}
                            <td className="border border-black p-2 print:p-1 font-semibold text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>{row.mean ?? row.avg ?? "-"}</td>
                            <td className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>
                              {(() => {
                                const covVal = row.cov ?? row.cv;
                                if (covVal != null && covVal !== "") return covVal;

                                const values = outputVals
                                  .map((v: any) => {
                                    if (v == null) return NaN;
                                    if (typeof v === "number") return v;
                                    if (typeof v === "string") return parseFloat(v);
                                    if (typeof v === "object" && "value" in v) return parseFloat((v as any).value);
                                    return NaN;
                                  })
                                  .filter((n: number) => !Number.isNaN(n));

                                if (values.length === 0) return "-";
                                const mean = values.reduce((a: number, b: number) => a + b, 0) / values.length;
                                if (!mean) return "-";
                                const variance = values.reduce((sum: number, n: number) => sum + Math.pow(n - mean, 2), 0) / values.length;
                                const stdDev = Math.sqrt(variance);
                                const computedCov = stdDev / mean;
                                return Number.isFinite(computedCov) ? computedCov.toFixed(4) : "-";
                              })()}
                            </td>
                            <td className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>
                              {(() => {
                                const covRaw = row.cov ?? row.cv;
                                const covNum = covRaw != null && covRaw !== "" ? parseFloat(String(covRaw)) : NaN;
                                const tolNum = parseFloat(String(testData.outputConsistency.toleranceValue ?? testData.outputConsistency.tolerance ?? "0.05"));
                                const op = testData.outputConsistency.toleranceOperator || "<=";
                                let computedRemark = row.remark;
                                if ((!computedRemark || computedRemark === "-") && !Number.isNaN(covNum) && !Number.isNaN(tolNum)) {
                                  switch (op) {
                                    case "<":
                                      computedRemark = covNum < tolNum ? "Pass" : "Fail";
                                      break;
                                    case ">":
                                      computedRemark = covNum > tolNum ? "Pass" : "Fail";
                                      break;
                                    case ">=":
                                      computedRemark = covNum >= tolNum ? "Pass" : "Fail";
                                      break;
                                    case "=":
                                      computedRemark = Math.abs(covNum - tolNum) < 0.0001 ? "Pass" : "Fail";
                                      break;
                                    case "<=":
                                    default:
                                      computedRemark = covNum <= tolNum ? "Pass" : "Fail";
                                  }
                                }

                                return (
                                  <span className={computedRemark === "Pass" || computedRemark === "PASS" ? "text-green-600 font-semibold" : computedRemark === "Fail" || computedRemark === "FAIL" ? "text-red-600 font-semibold" : ""}>
                                    {computedRemark || "-"}
                                  </span>
                                );
                              })()}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <div className="bg-gray-50 p-4 print:p-1 rounded border" style={{ padding: '2px 4px', marginTop: '4px' }}>
                  <p className="text-sm print:text-[9px]" style={{ fontSize: '11px', margin: '2px 0' }}>
                    <strong>Acceptance Criteria:</strong> CoV {testData.outputConsistency.toleranceOperator || "<="} {typeof testData.outputConsistency.tolerance === 'object' ? (testData.outputConsistency.tolerance?.value ?? "0.05") : (testData.outputConsistency.tolerance || "0.05")}
                  </p>
                </div>
              </div>
            );
            })()}
          </div>
        </ReportPage>
        )}

        {/* PAGE 6 - DETAILED TEST RESULTS (PART 4) - Tube Housing Leakage */}
        {hasRadiationLeakage && (
        <ReportPage>
          <div style={{ width: "100%", flex: 1 }}>
            {/* 6. Tube Housing Leakage — layout aligned with RadiographyFixed ViewServiceReport */}
            {testData.radiationLeakage && (testData.radiationLeakage.leakageMeasurements?.length > 0 || testData.radiationLeakage.fcd) && (
              <div className="mb-8 print:mb-2 print:break-inside-avoid test-section" style={{ marginBottom: "8px" }}>
                <h3 className="text-xl font-bold mb-2 print:text-sm" style={{ fontSize: "12px" }}>{nextDetailedSectionNumber()}. Tube Housing Leakage</h3>
                <div style={{ marginBottom: "4px" }}>
                  <table style={{ ...tableStyle, width: "100%" }} className="compact-table">
                    <thead>
                      <tr>
                        {["FDD (cm)", "kV", "mA", "Time (Sec)"].map((h) => (
                          <th key={h} style={cellStyle({ fontWeight: 700, border: "0.1px solid #666", padding: "1px 8px" })}>
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td style={cellStyle({ border: "0.1px solid #666", padding: "1px 8px" })}>
                          {testData.radiationLeakage.fcd || testData.radiationLeakage.settings?.[0]?.ffd || testData.radiationLeakage.settings?.[0]?.fdd || "100"}
                        </td>
                        <td style={cellStyle({ border: "0.1px solid #666", padding: "1px 8px" })}>
                          {testData.radiationLeakage.kv || testData.radiationLeakage.settings?.[0]?.kvp || testData.radiationLeakage.settings?.[0]?.kv || "-"}
                        </td>
                        <td style={cellStyle({ border: "0.1px solid #666", padding: "1px 8px" })}>
                          {testData.radiationLeakage.ma || testData.radiationLeakage.settings?.[0]?.ma || "-"}
                        </td>
                        <td style={cellStyle({ border: "0.1px solid #666", padding: "1px 8px" })}>
                          {testData.radiationLeakage.time || testData.radiationLeakage.settings?.[0]?.time || "-"}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                <p style={{ fontSize: "10px", marginBottom: "4px" }}>
                  <strong>Workload:</strong> {testData.radiationLeakage.workload || "-"} {testData.radiationLeakage.workloadUnit || "mA in one hour"}
                </p>
                {testData.radiationLeakage.leakageMeasurements?.length > 0 && (
                  <table style={{ ...tableStyle, fontSize: "10px" }} className="compact-table">
                    <thead>
                      <tr>
                        <th rowSpan={2} style={cellStyle({ fontWeight: 700, border: "0.1px solid #666", fontSize: "10px", width: "15%", verticalAlign: "middle" })}>
                          Location
                        </th>
                        <th colSpan={4} style={cellStyle({ fontWeight: 700, border: "0.1px solid #666", fontSize: "10px" })}>
                          Exposure Level (mGy)
                        </th>
                        <th rowSpan={2} style={cellStyle({ fontWeight: 700, border: "0.1px solid #666", fontSize: "10px", verticalAlign: "middle" })}>
                          Max
                        </th>
                        <th rowSpan={2} style={cellStyle({ fontWeight: 700, border: "0.1px solid #666", fontSize: "10px", verticalAlign: "middle" })}>
                          Result (mR in one hour)
                        </th>
                        <th rowSpan={2} style={cellStyle({ fontWeight: 700, border: "0.1px solid #666", fontSize: "10px", verticalAlign: "middle" })}>
                          Result (mGy in one hour)
                        </th>
                        <th rowSpan={2} style={cellStyle({ fontWeight: 700, border: "0.1px solid #666", fontSize: "10px", verticalAlign: "middle" })}>
                          Remarks
                        </th>
                      </tr>
                      <tr>
                        {["Front", "Back", "Left", "Right"].map((h) => (
                          <th key={h} style={cellStyle({ fontWeight: 700, border: "0.1px solid #666", fontSize: "10px" })}>
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {testData.radiationLeakage.leakageMeasurements.map((row: any, i: number) => {
                        const maValue = parseFloat(testData.radiationLeakage.ma || testData.radiationLeakage.settings?.[0]?.ma || "0");
                        const workloadValue = parseFloat(testData.radiationLeakage.workload || "0");
                        const unit = row.unit || "mGy/h";
                        const values = [row.front, row.back, row.left, row.right]
                          .map((v: any) => parseFloat(v) || 0)
                          .filter((v: number) => v > 0);
                        const parsedMax = parseFloat(String(row.max ?? ""));
                        const rowMax = !isNaN(parsedMax) && parsedMax > 0
                          ? parsedMax
                          : values.length > 0
                            ? Math.max(...values)
                            : 0;
                        let calcMR = "—";
                        let calcMGy = "—";
                        let remark = row.remark || "—";
                        if (rowMax > 0 && maValue > 0 && workloadValue > 0) {
                          // Same as generate: treat exposure as mGy/h by default → convert to mR/hr first
                          const exposureLevelMR = unit === "mGy/h" || !unit ? rowMax * 114 : rowMax;
                          const resMR = (workloadValue * exposureLevelMR) / (60 * maValue);
                          calcMR = resMR.toFixed(3);
                          calcMGy = (resMR / 114).toFixed(4);
                          if (!remark || remark === "—" || remark === "-") {
                            const tol = parseFloat(testData.radiationLeakage.toleranceValue || testData.radiationLeakage.tolerance || "1") || 1;
                            const op = String(testData.radiationLeakage.toleranceOperator || "less than").trim().toLowerCase();
                            const mgy = resMR / 114;
                            const scale = 10_000;
                            const mi = Math.round(mgy * scale);
                            const ti = Math.round(tol * scale);
                            if (op === ">" || op === "greater than" || op === "gt") remark = mi > ti ? "Pass" : "Fail";
                            else if (op === "=" || op === "==" || op === "equals" || op === "equal to") remark = mi === ti ? "Pass" : "Fail";
                            else remark = mi < ti ? "Pass" : "Fail";
                          }
                        }
                        return (
                          <tr key={i}>
                            <th scope="row" style={cellStyle({ border: "0.1px solid #666", fontSize: "10px", fontWeight: 700 })}>
                              {row.location || "-"}
                            </th>
                            {(["front", "back", "left", "right"] as const).map((k) => (
                              <td key={k} style={cellStyle({ border: "0.1px solid #666", fontSize: "10px" })}>
                                {(row as any)[k] || "-"}
                              </td>
                            ))}
                            <td style={cellStyle({ border: "0.1px solid #666", fontSize: "10px" })}>
                              {rowMax > 0 ? rowMax.toFixed(3) : row.max || "-"}
                            </td>
                            <td style={cellStyle({ border: "0.1px solid #666", fontSize: "10px" })}>{calcMR}</td>
                            <td style={cellStyle({ border: "0.1px solid #666", fontSize: "10px" })}>{calcMGy}</td>
                            <td style={cellStyle({ border: "0.1px solid #666", fontSize: "10px" })}>{remark}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
                {(() => {
                  const rll = testData.radiationLeakage;
                  const maValue = parseFloat(rll.ma || rll.settings?.[0]?.ma || "0");
                  const workloadValue = parseFloat(rll.workload || "0");
                  const getSummary = (match: (loc: string) => boolean) => {
                    const row = rll.leakageMeasurements?.find((m: any) => match(String(m.location || "").toLowerCase()));
                    if (!row) return null;
                    const unit = row.unit || "mGy/h";
                    const values = [row.front, row.back, row.left, row.right]
                      .map((v: any) => parseFloat(v) || 0)
                      .filter((v: number) => v > 0);
                    const parsedMax = parseFloat(String(row.max ?? ""));
                    const rowMax = !isNaN(parsedMax) && parsedMax > 0
                      ? parsedMax
                      : values.length > 0
                        ? Math.max(...values)
                        : 0;
                    if (rowMax <= 0 || maValue <= 0 || workloadValue <= 0) return null;
                    const exposureLevelMR = unit === "mGy/h" || !unit ? rowMax * 114 : rowMax;
                    const resMR = (workloadValue * exposureLevelMR) / (60 * maValue);
                    return { rowMax, unit, exposureLevelMR, resMR, resMGy: resMR / 114 };
                  };
                  const tubeSummary = getSummary((loc) => loc.includes("tube") && !loc.includes("collimator"));
                  const collimatorSummary = getSummary((loc) => loc.includes("collimator"));
                  const maxLabel = (s: NonNullable<ReturnType<typeof getSummary>>) =>
                    s.unit === "mGy/h" || !s.unit
                      ? `${s.rowMax.toFixed(2)} mGy/h (= ${s.exposureLevelMR.toFixed(2)} mR/hr)`
                      : `${s.rowMax.toFixed(2)} mR/hr`;
                  return (
                    <div style={{ marginTop: "6px" }}>
                      <div style={{ border: "1px solid #888", padding: "4px 8px", marginBottom: "4px", background: "#fafafa" }}>
                        <p style={{ fontSize: "10px", fontWeight: "bold", marginBottom: "2px" }}>Calculation Formula:</p>
                        <p style={{ fontSize: "10px", textAlign: "center", fontFamily: "monospace", border: "1px dashed #999", padding: "2px" }}>
                          Maximum Leakage (mR in one hour) = (Workload × Max Exposure mR/hr) / (60 × mA)
                        </p>
                        <p style={{ fontSize: "9px", marginTop: "2px", color: "#555", fontStyle: "italic" }}>
                          Where: Workload = {workloadValue} mA in one hour | mA = {maValue} | 1 mGy = 114 mR
                        </p>
                      </div>
                      <div style={{ display: "flex", gap: "8px" }}>
                        {tubeSummary && (
                          <div style={{ flex: 1, border: "0.1px solid #666", padding: "4px", fontSize: "10px" }}>
                            <p style={{ fontWeight: "bold", marginBottom: "2px" }}>Tube Housing Summary:</p>
                            <p>
                              Max Measured: <strong>{maxLabel(tubeSummary)}</strong>
                            </p>
                            <p>
                              Result: <strong>{tubeSummary.resMR.toFixed(3)} mR in one hour</strong>
                            </p>
                            <p>
                              In mGy: <strong>{tubeSummary.resMGy.toFixed(4)} mGy in one hour</strong>
                            </p>
                          </div>
                        )}
                        {collimatorSummary && (
                          <div style={{ flex: 1, border: "0.1px solid #666", padding: "4px", fontSize: "10px" }}>
                            <p style={{ fontWeight: "bold", marginBottom: "2px" }}>Collimator Summary:</p>
                            <p>
                              Max Measured: <strong>{maxLabel(collimatorSummary)}</strong>
                            </p>
                            <p>
                              Result: <strong>{collimatorSummary.resMR.toFixed(3)} mR in one hour</strong>
                            </p>
                            <p>
                              In mGy: <strong>{collimatorSummary.resMGy.toFixed(4)} mGy in one hour</strong>
                            </p>
                          </div>
                        )}
                      </div>
                      <p style={{ fontSize: "10px", marginTop: "4px", border: "0.1px solid #666", padding: "2px 6px" }}>
                        <strong>Tolerance:</strong> Calculated leakage (in one hour) must satisfy{" "}
                        {(() => {
                          const op = String(rll.toleranceOperator || "less than").trim().toLowerCase();
                          const symbol =
                            op === ">" || op === "greater than" || op === "gt"
                              ? ">"
                              : op === "=" || op === "==" || op === "equals" || op === "equal to"
                                ? "="
                                : "<";
                          const tolVal = rll.toleranceValue || "1";
                          const mr = (parseFloat(String(tolVal)) || 0) * 114;
                          return (
                            <strong>
                              {symbol} {tolVal} ({mr.toFixed(3)} mR) in one hour.
                            </strong>
                          );
                        })()}
                      </p>
                    </div>
                  );
                })()}
              </div>
            )}
          </div>
        </ReportPage>
        )}

        {/* PAGE 7 - DETAILED TEST RESULTS (PART 5) - Radiation Protection Survey (Details & Measured Levels) */}
        {hasSurvey && (
        <ReportPage>
          <div style={{ width: "100%", flex: 1 }}>
            {radiationProtectionSurveyView && (
              <div className="mb-4 test-section" style={{ marginBottom: "8px" }}>
                <h3 className="text-xl font-bold mb-2 print:text-sm" style={{ fontSize: "12px" }}>
                  {nextDetailedSectionNumber()}. Details of Radiation Protection Survey
                </h3>
                {(radiationProtectionSurveyView.surveyDate || radiationProtectionSurveyView.hasValidCalibration) && (
                  <div style={{ marginBottom: "4px" }}>
                    <p style={{ fontSize: "10px", fontWeight: "bold", marginBottom: "2px" }}>Survey Details</p>
                    <table style={tableStyle} className="compact-table">
                      <tbody>
                        <tr>
                          <th scope="row" style={cellStyle({ width: "60%", border: "0.1px solid #666", padding: "2px 6px", fontWeight: 700 })}>
                            Date of Radiation Protection Survey
                          </th>
                          <td style={cellStyle({ border: "0.1px solid #666" })}>
                            {radiationProtectionSurveyView.surveyDate ? formatDate(radiationProtectionSurveyView.surveyDate) : "-"}
                          </td>
                        </tr>
                        <tr>
                          <th scope="row" style={cellStyle({ border: "0.1px solid #666", padding: "2px 6px", fontWeight: 700 })}>
                            Whether Radiation Survey Meter used has Valid Calibration Certificate
                          </th>
                          <td style={cellStyle({ border: "0.1px solid #666" })}>{radiationProtectionSurveyView.hasValidCalibration || "-"}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                )}
                {(radiationProtectionSurveyView.appliedCurrent || radiationProtectionSurveyView.appliedVoltage) && (
                  <div style={{ marginBottom: "4px" }}>
                    <p style={{ fontSize: "10px", fontWeight: "bold", marginBottom: "2px" }}>Equipment Setting</p>
                    <table style={tableStyle} className="compact-table">
                      <tbody>
                        {[
                          ["Applied Current (mA)", radiationProtectionSurveyView.appliedCurrent],
                          ["Applied Voltage (kV)", radiationProtectionSurveyView.appliedVoltage],
                          ["Exposure Time(s)", radiationProtectionSurveyView.exposureTime],
                          ["Workload (mA min/week)", radiationProtectionSurveyView.workload],
                        ].map(([label, val]) => (
                          <tr key={String(label)}>
                            <th scope="row" style={cellStyle({ width: "50%", border: "0.1px solid #666", padding: "2px 6px", fontWeight: 700 })}>
                              {label}
                            </th>
                            <td style={cellStyle({ border: "0.1px solid #666" })}>{(val as any) || "-"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                {radiationProtectionSurveyView.locations?.length > 0 && (
                  <div style={{ marginBottom: "4px" }}>
                    <p style={{ fontSize: "10px", fontWeight: "bold", marginBottom: "2px" }}>
                      3. Measured Maximum Radiation Levels (mR/hr) at different Locations
                    </p>
                    <table style={tableStyle} className="compact-table">
                      <thead>
                        <tr>
                          {["Location", "Max. Radiation Level", "Result", "Remarks"].map((h) => (
                            <th key={h} style={cellStyle({ fontWeight: 700, border: "0.1px solid #666" })}>
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {radiationProtectionSurveyView.locations.map((loc: any, i: number) => (
                          <tr key={i}>
                            <td style={cellStyle({ border: "0.1px solid #666", padding: "2px 6px", textAlign: "left" })}>{loc.location || "-"}</td>
                            <td style={cellStyle({ border: "0.1px solid #666" })}>{loc.mRPerHr ? `${loc.mRPerHr} mR/hr` : "-"}</td>
                            <td style={cellStyle({ border: "0.1px solid #666" })}>{loc.mRPerWeek ? `${loc.mRPerWeek} mR/week` : "-"}</td>
                            <td style={cellStyle({ border: "0.1px solid #666" })}>{loc.result || "-"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        </ReportPage>
        )}

        {/* PAGE 8 - DETAILED TEST RESULTS (PART 6) - Radiation Protection Survey (Summary) */}
        {hasSurvey && (
        <ReportPage>
          <div style={{ width: "100%", flex: 1 }}>
            {radiationProtectionSurveyView && (
              <div className="mb-4 test-section" style={{ marginBottom: "8px" }}>
                <div style={{ marginBottom: "4px" }}>
                  <p style={{ fontSize: "10px", fontWeight: "bold", marginBottom: "2px" }}>Calculation Formula</p>
                  <table style={tableStyle} className="compact-table">
                    <tbody>
                      <tr>
                        <td style={cellStyle({ border: "0.1px solid #666", padding: "2px 6px", textAlign: "left" })}>
                          Maximum Radiation level/week (mR/wk) = Work Load X Max. Radiation Level (mR/hr) / (60 X mA used for measurement)
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                {radiationProtectionSurveyView.locations?.length > 0 &&
                  (() => {
                    const workerLocs = radiationProtectionSurveyView.locations.filter((loc: any) => loc.category === "worker");
                    const publicLocs = radiationProtectionSurveyView.locations.filter((loc: any) => loc.category === "public");
                    const maxWorkerLoc = workerLocs.reduce(
                      (max: any, loc: any) => ((parseFloat(loc.mRPerWeek) || 0) > (parseFloat(max.mRPerWeek) || 0) ? loc : max),
                      workerLocs[0] || { mRPerHr: "", location: "" }
                    );
                    const maxPublicLoc = publicLocs.reduce(
                      (max: any, loc: any) => ((parseFloat(loc.mRPerWeek) || 0) > (parseFloat(max.mRPerWeek) || 0) ? loc : max),
                      publicLocs[0] || { mRPerHr: "", location: "" }
                    );
                    const maxWorkerWeekly = Math.max(...workerLocs.map((r: any) => parseFloat(r.mRPerWeek) || 0), 0).toFixed(3);
                    const maxPublicWeekly = Math.max(...publicLocs.map((r: any) => parseFloat(r.mRPerWeek) || 0), 0).toFixed(3);
                    const workerResult = parseFloat(maxWorkerWeekly) > 0 ? (parseFloat(maxWorkerWeekly) <= 40 ? "Pass" : "Fail") : "";
                    const publicResult = parseFloat(maxPublicWeekly) > 0 ? (parseFloat(maxPublicWeekly) <= 2 ? "Pass" : "Fail") : "";
                    return (
                      <div style={{ marginBottom: "4px" }}>
                        <p style={{ fontSize: "10px", fontWeight: "bold", marginBottom: "2px" }}>Summary of Maximum Radiation Level/week (mR/wk)</p>
                        <table style={tableStyle} className="compact-table">
                          <thead>
                            <tr>
                              {["Category", "Result", "Remarks"].map((h) => (
                                <th key={h} style={cellStyle({ fontWeight: 700, border: "0.1px solid #666" })}>
                                  {h}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            <tr>
                              <th scope="row" style={cellStyle({ border: "0.1px solid #666", fontWeight: 700 })}>
                                For Radiation Worker
                              </th>
                              <td style={cellStyle({ border: "0.1px solid #666" })}>{maxWorkerWeekly || "0.000"} mR/week</td>
                              <td style={cellStyle({ border: "0.1px solid #666" })}>{workerResult || "-"}</td>
                            </tr>
                            <tr>
                              <th scope="row" style={cellStyle({ border: "0.1px solid #666", fontWeight: 700 })}>
                                For Public
                              </th>
                              <td style={cellStyle({ border: "0.1px solid #666" })}>{maxPublicWeekly || "0.000"} mR/week</td>
                              <td style={cellStyle({ border: "0.1px solid #666" })}>{publicResult || "-"}</td>
                            </tr>
                          </tbody>
                        </table>
                        <div style={{ marginTop: "4px", fontSize: "10px" }}>
                          {maxWorkerLoc.mRPerHr && parseFloat(maxWorkerLoc.mRPerHr) > 0 && (
                            <div style={{ border: "1px solid #ccc", padding: "3px 6px", marginBottom: "3px" }}>
                              <p style={{ fontWeight: "bold" }}>Calculation for Maximum Radiation Level/week (For Radiation Worker):</p>
                              <p>
                                <strong>Location:</strong> {maxWorkerLoc.location}
                              </p>
                              <p>
                                <strong>Formula:</strong> ({radiationProtectionSurveyView.workload || "—"} × {maxWorkerLoc.mRPerHr || "—"}) / (60 ×{" "}
                                {radiationProtectionSurveyView.appliedCurrent || "—"}) = {maxWorkerWeekly} mR/week
                              </p>
                            </div>
                          )}
                          {maxPublicLoc.mRPerHr && parseFloat(maxPublicLoc.mRPerHr) > 0 && (
                            <div style={{ border: "1px solid #ccc", padding: "3px 6px", marginBottom: "3px" }}>
                              <p style={{ fontWeight: "bold" }}>Calculation for Maximum Radiation Level/week (For Public):</p>
                              <p>
                                <strong>Location:</strong> {maxPublicLoc.location}
                              </p>
                              <p>
                                <strong>Formula:</strong> ({radiationProtectionSurveyView.workload || "—"} × {maxPublicLoc.mRPerHr || "—"}) / (60 ×{" "}
                                {radiationProtectionSurveyView.appliedCurrent || "—"}) = {maxPublicWeekly} mR/week
                              </p>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })()}
                <div style={{ marginBottom: "4px" }}>
                  <p style={{ fontSize: "10px", fontWeight: "bold", marginBottom: "2px" }}>Permissible Limit</p>
                  <table style={tableStyle} className="compact-table">
                    <tbody>
                      <tr>
                        <th scope="row" style={cellStyle({ width: "50%", border: "0.1px solid #666", padding: "2px 6px", fontWeight: 700 })}>
                          For location of Radiation Worker
                        </th>
                        <td style={cellStyle({ border: "0.1px solid #666" })}>20 mSv in a year (40 mR/week)</td>
                      </tr>
                      <tr>
                        <th scope="row" style={cellStyle({ border: "0.1px solid #666", padding: "2px 6px", fontWeight: 700 })}>
                          For Location of Member of Public
                        </th>
                        <td style={cellStyle({ border: "0.1px solid #666" })}>1 mSv in a year (2mR/week)</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </ReportPage>
        )}

        {!hasAnyDetailed && (
        <ReportPage>
          <div style={{ width: "100%", flex: 1 }}>
            <h2 className="font-bold text-center underline mb-4" style={{ fontSize: "16px" }}>DETAILED TEST RESULTS</h2>
            <p className="text-center text-xl text-gray-500 mt-32">
              No test results available yet.
            </p>
          </div>
        </ReportPage>
        )}

        {/* PAGE - Declaration + Final Signatures */}
        <ReportPage isLast>
          <div style={{ width: "100%", flex: 1 }}>
            <ReportPdfPageDeclaration
              qaTestDate={formatDate(report.testDate || "")}
              customerCity={placeValue}
              engineerId={report.engineerId}
              engineerName={report.engineerNameRPId}
              rpId={report.rpId}
              reportStatus={report.reportStatus}
              authorizedSignatoryName={report.authorizedSignatoryName}
              authorizedSignatorySignature={report.authorizedSignatorySignature}
            />
          </div>
        </ReportPage>
      </div>

      <style>{`
        .fixed-report-pdf {
          font-family: "Times New Roman", Times, serif;
          color: #000;
          font-size: 11px;
          line-height: 1.3;
        }
        .fixed-report-pdf h1,
        .fixed-report-pdf h2,
        .fixed-report-pdf h3,
        .fixed-report-pdf h4 {
          font-family: "Times New Roman", Times, serif;
          font-weight: 700;
          color: #000;
        }
        .fixed-report-pdf table {
          border-collapse: collapse !important;
          border-spacing: 0 !important;
          border-width: 0.1px !important;
          border-style: solid !important;
          border-color: #666 !important;
          text-align: center !important;
          width: 100%;
        }
        .fixed-report-pdf td,
        .fixed-report-pdf th {
          border-width: 0.1px !important;
          border-style: solid !important;
          border-color: #666 !important;
          box-sizing: border-box !important;
          vertical-align: middle !important;
          text-align: center !important;
          padding-top: 8px !important;
          padding-bottom: 8px !important;
          padding-left: 2px !important;
          padding-right: 2px !important;
          line-height: 1.1 !important;
          vertical-align: middle !important;
        }
        .is-generating-pdf td,
        .is-generating-pdf th {
          padding-top: 4px !important;
          padding-bottom: 12px !important;
        }
        .fixed-report-pdf .report-pdf-page-shell,
        .fixed-report-pdf .report-pdf-last-page-shell {
          display: flex !important;
          flex-direction: column !important;
          min-height: 297mm !important;
          height: auto !important;
          box-sizing: border-box !important;
          background: white !important;
        }
        @media print {
          body { -webkit-print-color-adjust: exact; margin: 0; padding: 0; }
          @page { margin: 0; size: A4; }
          .fixed-report-pdf { width: 210mm; margin: 0 auto; }
          .fixed-report-pdf .report-pdf-page-shell,
          .fixed-report-pdf .report-pdf-last-page-shell {
            margin: 0 !important;
            box-shadow: none !important;
            page-break-after: always !important;
          }
        }
      `}</style>
    </>
  );
};

export default ViewServiceReportOPG;
