// src/components/reports/ViewServiceReportCBCT.tsx
import { normalizePlusMinusSign } from "../shared/mainTestTableDisplay";
import React, { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { getDetails, getReportHeaderForCBCT, getRadiationProtectionSurveyByServiceIdForCBCT, getTools, getAssignedToolsForEngineerByMachine , saveReportPdfForCBCT } from "../../../../../../api";
import { estimateReportPages, generatePDF } from "../../../../../../utils/generatePDF";
import MainTestTableForDentalConeBeamCT from "./MainTestTableForDentalConeBeamCT";
import { ReportPdfPageHeader, type ReportPdfPageHeaderData } from "../RadiographyFixed/component/Header";
import { ReportPdfPageFooter } from "../RadiographyFixed/component/Footer";
import { ReportPdfPageFooterEnd } from "../RadiographyFixed/component/FooterEnd";
import { ReportPdfPageNoteQR } from "../RadiographyFixed/component/NoteQR";
import { ReportPdfPageDeclaration } from "../RadiographyFixed/component/Declaration";
import { evaluateTotalFiltrationPassFail } from "../totalFiltrationPassFail";
import { EmbeddedViewReportPdfProps, getEmbeddedReportContentId, saveGeneratedReportPdfToDb, useEmbeddedReportPdfAutoSave } from "../shared/embeddedViewReportPdf";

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
  qaTestSubmittedAt?: string;
  authorizedSignatoryName?: string;
  authorizedSignatorySignature?: string;

  // All CBCT Tests
  AccuracyOfIrradiationTimeCBCT?: any;
  AccuracyOfOperatingPotentialCBCT?: any;
  OutputConsistencyForCBCT?: any;
  LinearityOfMaLoadingCBCT?: any;
  RadiationLeakageTestCBCT?: any;
  RadiationProtectionSurveyCBCT?: any;
}

const defaultNotes: Note[] = [
  { slNo: "5.1", text: "The Test Report relates only to the above item only." },
  { slNo: "5.2", text: "Publication or reproduction of this Certificate in any form other than by complete set of the whole report & in the language written, is not permitted without the written consent of ABPL." },
  { slNo: "5.3", text: "Corrections/erasing invalidates the Test Report." },
  { slNo: "5.4", text: "Referred standard for Testing: AERB Safety Code for Medical Diagnostic X-ray Equipment and Installations." },
  { slNo: "5.5", text: "Any error in this Report should be brought to our knowledge within 30 days from the date of this report." },
  { slNo: "5.6", text: "Results reported are valid at the time of and under the stated conditions of measurements." },
  { slNo: "5.7", text: "Name, Address & Contact detail is provided by Customer." },
];

const pickUlrFromObject = (obj: any): string => {
  if (!obj || typeof obj !== "object") return "";
  const candidates = [
    obj.reportULRNumber,
    obj.reportUlrNumber,
    obj.reportULRNo,
    obj.ulrNumber,
    obj.ulrNo,
  ];
  for (const value of candidates) {
    if (value === null || value === undefined) continue;
    const s = String(value).trim();
    if (!s || s.toLowerCase() === "n/a") continue;
    return s;
  }
  return "";
};

const pickUlrFromQaTests = (qaTests: any): string => {
  if (!Array.isArray(qaTests)) return "";
  for (const test of qaTests) {
    const ulr = pickUlrFromObject(test);
    if (ulr) return ulr;
  }
  return "";
};

interface ViewServiceReportCBCTProps extends EmbeddedViewReportPdfProps {}

const ViewServiceReportCBCT: React.FC<ViewServiceReportCBCTProps> = ({
  serviceIdProp,
  embedded = false,
  refreshKey = 0,
  onReportLoaded,
  autoSavePdfToken = 0,
  onPdfSaveComplete,
  saveReportPdf = saveReportPdfForCBCT,
  pdfFilenamePrefix = "CBCT",
}) => {
  const [searchParams] = useSearchParams();
  const serviceId = serviceIdProp || searchParams.get("serviceId");
  const reportContentId = getEmbeddedReportContentId(embedded);

  const [loading, setLoading] = useState(true);
  const [report, setReport] = useState<ReportData | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [testData, setTestData] = useState<any>({});
  const [totalPages, setTotalPages] = useState<number>(1);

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
        const [response, detailsRes, toolsRes] = await Promise.all([
          getReportHeaderForCBCT(serviceId),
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
          const dd = detailsRes?.data?.data || detailsRes?.data || {};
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
          const detailsData = (detailsRes as any)?.data?.data || (detailsRes as any)?.data || {};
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
          const resolvedUlr =
            pickUlrFromObject(data) ||
            pickUlrFromQaTests((detailsRes as any)?.data?.qaTests) ||
            "N/A";
          const toNumber = (v: any): number => {
            if (v == null || v === "") return NaN;
            if (typeof v === "number") return v;
            if (typeof v === "string") return parseFloat(v);
            if (typeof v === "object" && "value" in v) return parseFloat((v as any).value);
            return NaN;
          };
          const firstValidNumber = (...vals: any[]): number => {
            for (const val of vals) {
              const n = toNumber(val);
              if (Number.isFinite(n)) return n;
            }
            return NaN;
          };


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
            reportULRNumber: resolvedUlr,
            testReportNumber: data.testReportNumber || "N/A",
            issueDate: data.issueDate || "",
            nomenclature: data.nomenclature || "Dental Cone Beam CT (CBCT)",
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
            qaTestSubmittedAt: data.qaTestSubmittedAt || "",
            authorizedSignatoryName:
              (typeof data.authorizedSignatory === "object" && data.authorizedSignatory?.name) ||
              data.authorizedSignatoryName ||
              "",
            authorizedSignatorySignature:
              (typeof data.authorizedSignatory === "object" && data.authorizedSignatory?.signature) ||
              data.authorizedSignatorySignature ||
              "",
          });

          // Transform API data to match component expectations
          const operatingPotentialData = data.AccuracyOfOperatingPotentialCBCT;
          let transformedOperatingPotential = null;

          if (operatingPotentialData) {
            // Transform measurements array to rows array
            const rows = operatingPotentialData.measurements?.map((measurement: any) => ({
              appliedKvp: measurement.appliedKvp || measurement.appliedKVp || "-",
              averageKvp: measurement.averageKvp || measurement.averageKVp || "-",
              measuredValues: measurement.measuredValues || measurement.measured || [],
              remarks: measurement.remarks || measurement.remark || "-",
            })) || [];

            transformedOperatingPotential = {
              ...operatingPotentialData,
              rows: rows,
              toleranceSign: operatingPotentialData.tolerance?.sign || operatingPotentialData.tolerance?.type || "±",
              toleranceValue: operatingPotentialData.tolerance?.value || "2.0",
              mAStations: operatingPotentialData.mAStations || [],
            };
          }

          // Transform RadiationLeakageTestCBCT data to match component expectations
          const radiationLeakageData = data.RadiationLeakageTestCBCT;
          let transformedRadiationLeakage = null;

          if (radiationLeakageData) {
            // Transform leakageMeasurements array to leakageRows array
            const toleranceValue = parseFloat(radiationLeakageData.toleranceValue || radiationLeakageData.tolerance || "1");
            const toleranceOperator = radiationLeakageData.toleranceOperator || "less than or equal to";
            const workloadValue = firstValidNumber(radiationLeakageData.workload, 0);

            const leakageRows = (radiationLeakageData.leakageMeasurements || radiationLeakageData.leakageRows || []).map((measurement: any) => {
              const numFrom = (v: any) => {
                if (v == null || v === "") return 0;
                if (typeof v === "number") return v;
                if (typeof v === "string") return parseFloat(v) || 0;
                if (typeof v === "object" && "value" in v) return parseFloat((v as any).value) || 0;
                return 0;
              };
              // Calculate max if not provided
              let maxValue = measurement.max;
              if (!maxValue || maxValue === "" || maxValue === "-") {
                const values = [
                  measurement.left,
                  measurement.right,
                  measurement.front,
                  measurement.back,
                  measurement.top,
                  measurement.up,
                  measurement.down
                ]
                  .map((v: any) => numFrom(v))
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
                  const tolOpNormalized = toleranceOperator.toLowerCase();
                  if (tolOpNormalized === "<=" || tolOpNormalized === "less than or equal to") {
                    remark = maxNum <= toleranceValue ? "Pass" : "Fail";
                  } else if (tolOpNormalized === ">=" || tolOpNormalized === "greater than or equal to") {
                    remark = maxNum >= toleranceValue ? "Pass" : "Fail";
                  } else if (tolOpNormalized === "<" || tolOpNormalized === "less than") {
                    remark = maxNum < toleranceValue ? "Pass" : "Fail";
                  } else if (tolOpNormalized === ">" || tolOpNormalized === "greater than") {
                    remark = maxNum > toleranceValue ? "Pass" : "Fail";
                  } else if (tolOpNormalized === "=" || tolOpNormalized === "equal to") {
                    remark = Math.abs(maxNum - toleranceValue) < 0.001 ? "Pass" : "Fail";
                  } else {
                    remark = "-";
                  }
                } else {
                  remark = "-";
                }
              }

              const fmt = (v: any) => {
                if (v == null || v === "" || v === undefined) return "-";
                if (typeof v === "object" && "value" in v) {
                  const val = (v as any).value;
                  return val != null && val !== "" ? String(val) : "-";
                }
                return String(v);
              };
              return {
                location: measurement.location ?? "-",
                left: fmt(measurement.left ?? measurement.Left),
                right: fmt(measurement.right ?? measurement.Right),
                front: fmt(measurement.front ?? measurement.Front),
                back: fmt(measurement.back ?? measurement.Back),
                top: fmt(measurement.top ?? measurement.Top),
                up: fmt(measurement.up ?? measurement.Up),
                down: fmt(measurement.down ?? measurement.Down),
                max: maxValue,
                unit: measurement.unit || "mGy/h",
                remark: remark,
              };
            });

            // Handle settings - could be array or single object, and check various possible field names
            let settingsArray = [];
            const rawSettings = radiationLeakageData.measurementSettings || radiationLeakageData.settings || radiationLeakageData.measurementSettingsArray;

            if (Array.isArray(rawSettings) && rawSettings.length > 0) {
              settingsArray = rawSettings;
            } else if (rawSettings && typeof rawSettings === 'object' && !Array.isArray(rawSettings)) {
              settingsArray = [rawSettings];
            } else if (radiationLeakageData.ma || radiationLeakageData.mA || radiationLeakageData.kv || radiationLeakageData.kvp || radiationLeakageData.time) {
              // Fallback: create settings array from top-level fields
              settingsArray = [{
                ma: radiationLeakageData.ma || radiationLeakageData.mA || "",
                kv: radiationLeakageData.kv || radiationLeakageData.kvp || "",
                time: radiationLeakageData.time || "",
                ffd: radiationLeakageData.ffd || ""
              }];
            }

            transformedRadiationLeakage = {
              ...radiationLeakageData,
              leakageRows: leakageRows,
              settings: settingsArray,
              workload: workloadValue,
              ma: firstValidNumber(
                radiationLeakageData.ma,
                radiationLeakageData.mA,
                settingsArray?.[0]?.ma,
                settingsArray?.[0]?.mA,
                settingsArray?.[0]?.appliedCurrent,
                radiationLeakageData.measurementSettings?.[0]?.ma,
                radiationLeakageData.measurementSettings?.[0]?.mA
              ),
              toleranceValue: toleranceValue,
              maxLeakageResult: radiationLeakageData.maxLeakageResult || '',
              maxRadiationLeakage: radiationLeakageData.maxRadiationLeakage || '',
            };
          }

          setTestData({
            hasTimer: data.hasTimer, // Include hasTimer from saved report header
            irradiationTime: data.AccuracyOfIrradiationTimeCBCT || null,
            operatingPotential: transformedOperatingPotential,
            outputConsistency: data.OutputConsistencyForCBCT || null,
            linearityOfMaLoading: data.LinearityOfMaLoadingCBCT || null,
            radiationLeakage: transformedRadiationLeakage,
            radiationSurvey: data.RadiationProtectionSurveyCBCT || null,
            totalFiltration: operatingPotentialData?.totalFiltration ?? data.AccuracyOfOperatingPotentialCBCT?.totalFiltration ?? null,
          });

          // Fetch radiation protection survey directly to ensure locations are populated
          try {
            const surveyRes = await getRadiationProtectionSurveyByServiceIdForCBCT(serviceId);
            const surveyData = surveyRes?.data?.data || surveyRes?.data || surveyRes;
            if (surveyData?.locations?.length > 0) {
              setTestData((prev: any) => ({ ...prev, radiationSurvey: surveyData }));
            }
          } catch { /* ignore */ }

          // Transform LinearityOfMaLoadingCBCT data
          const linearityData = data.LinearityOfMaLoadingCBCT;
          if (linearityData && Array.isArray(linearityData.table2)) {
            const maxMeas = Math.max(
              0,
              ...linearityData.table2.map((r: any) => (Array.isArray(r.measuredOutputs) ? r.measuredOutputs.length : 0))
            );
            const rawSavedHeaders = Array.isArray(linearityData.measHeaders)
              ? linearityData.measHeaders
              : Array.isArray(linearityData.measurementHeaders)
                ? linearityData.measurementHeaders
                : [];
            // Keep slot positions: do not drop empty strings before padding (avoids header/value shift)
            const savedHeaders = rawSavedHeaders.map((h: any) => String(h ?? "").trim());
            const cleanedNamed = savedHeaders.filter(Boolean);
            const measurementHeaders =
              maxMeas > 0 || cleanedNamed.length > 0
                ? Array.from({ length: Math.max(maxMeas, savedHeaders.length, cleanedNamed.length) }, (_, i) =>
                    savedHeaders[i] || cleanedNamed[i] || `Meas ${i + 1}`
                  )
                : ["Meas 1", "Meas 2", "Meas 3"];

            const table1Raw = Array.isArray(linearityData.table1)
              ? linearityData.table1[0]
              : linearityData.table1;

            setTestData((prev: any) => ({
              ...prev,
              linearityOfMaLoading: {
                ...linearityData,
                table1: table1Raw || linearityData.table1,
                measurementHeaders,
                measHeaders: measurementHeaders,
                table2Rows: linearityData.table2.map((r: any, i: number) => {
                  const maRaw = r.ma != null ? String(r.ma) : "";
                  const mAsRange =
                    r.mAsRange ||
                    r.mAsApplied ||
                    (maRaw ? maRaw.replace(/\s*mAs$/i, "").trim() : "") ||
                    "-";
                  const outputs = Array.isArray(r.measuredOutputs) ? r.measuredOutputs : [];
                  return {
                    id: String(i + 1),
                    ma: maRaw || "-",
                    mAsRange,
                    mAsApplied: r.mAsApplied || mAsRange,
                    measuredOutputs: Array.from({ length: measurementHeaders.length }, (_, idx) => {
                      const v = outputs[idx];
                      return v != null && String(v).trim() !== "" ? String(v) : "";
                    }),
                    average: r.average || "-",
                    x: r.x || "-",
                    xMax: r.xMax || "-",
                    xMin: r.xMin || "-",
                    col: r.col || "-",
                    remarks: r.remarks || "-",
                  };
                }),
              },
            }));
          }
          onReportLoaded?.();
        } else {
          setNotFound(true);
        }
      } catch (err) {
        console.error("Failed to load CBCT report:", err);
        setNotFound(true);
      } finally {
        setLoading(false);
        setIsRefreshing(false);
      }
    };

    fetchReport();
  }, [serviceId, refreshKey]);

  const formatDate = (dateStr: string) => (!dateStr ? "-" : new Date(dateStr).toLocaleDateString("en-GB"));

  useEffect(() => {
    if (loading || !report || notFound) return;
    const timer = setTimeout(() => {
      setTotalPages(estimateReportPages("report-content"));
    }, 50);
    return () => clearTimeout(timer);
  }, [loading, report, notFound, testData]);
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
    if (loading) return <div className="min-h-screen flex items-center justify-center text-2xl font-semibold">Loading CBCT Report...</div>;
    if (notFound || !report) {
    return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center">
    <div className="bg-white p-10 rounded-lg shadow-xl text-center">
    <h2 className="text-2xl font-bold text-red-600 mb-4">Report Not Found</h2>
    <p>Please save the CBCT report header first.</p>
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
  const headerReport: ReportPdfPageHeaderData = {
    srfNumber: report.srfNumber ?? "",
    srfDate: report.srfDate != null ? String(report.srfDate) : "",
    reportULRNumber: report.reportULRNumber,
  };
  const ReportPage: React.FC<{ isLast?: boolean; children: React.ReactNode }> = ({ isLast, children }) => (
    <div
      className={`bg-white shadow-2xl print:shadow-none ${isLast ? "report-pdf-last-page-shell" : "report-pdf-page-shell"}`}
      style={{
        pageBreakAfter: "always",
        display: "flex",
        flexDirection: "column",
        width: "210mm",
        boxSizing: "border-box",
        minHeight: "297mm",
        margin: "20px auto",
        padding: "15mm 20mm",
      }}
    >
      <ReportPdfPageHeader report={headerReport} formatDate={formatDate} />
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
  const nextDetailedSectionNumber = (() => {
    let index = 1;
    return () => index++;
  })();

  return (
    <>
      {/* Floating Buttons */}
      {!embedded && (

        <div className="fixed bottom-8 right-8 print:hidden z-50 flex flex-col gap-4">
        {/* <button onClick={() => window.print()} className="bg-blue-600 hover:bg-blue-700 text-white font-bold text-xl py-5 px-12 rounded-xl shadow-2xl">
          Print
        </button> */}
        <button onClick={downloadPDF} className="download-pdf-btn bg-green-600 hover:bg-green-700 text-white font-bold text-xl py-5 px-12 rounded-xl shadow-2xl">
          Download PDF
        </button>
      </div>
      )}

      <div id={reportContentId} className="fixed-report-pdf">
        {/* PAGE 1 - MAIN REPORT */}
        <ReportPage>
          <h1 className="text-center font-bold underline mb-2" style={{ fontSize: "15px" }}>
            QA TEST REPORT FOR DENTAL CONE BEAM CT (CBCT)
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
                ["No. of pages", String(totalPages || "-")],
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
          <div className="max-w-5xl mx-auto print:max-w-none" style={{ width: '100%', maxWidth: 'none' }}>
            <MainTestTableForDentalConeBeamCT testData={testData} />
          </div>
        </ReportPage>

        {/* PAGE 3+ - DETAILED TEST RESULTS */}
        <ReportPage>
          <div className="max-w-5xl mx-auto print:max-w-none" style={{ width: '100%', maxWidth: 'none' }}>
            <h2 className="font-bold text-center underline mb-4" style={{ fontSize: "16px" }}>DETAILED TEST RESULTS</h2>

            {/* 1. Accuracy of Irradiation Time */}
            {testData.irradiationTime?.irradiationTimes?.length > 0 && (
              <div className="mb-8 print:mb-2 print:break-inside-avoid test-section" style={{ marginBottom: '8px' }}>
                <h3 className="text-xl font-bold mb-6 print:mb-1 print:text-sm" style={{ marginBottom: '4px', fontSize: '12px' }}>{nextDetailedSectionNumber()}. Accuracy of Irradiation Time</h3>
                {testData.irradiationTime.testConditions && (
                  <div className="mb-6 print:mb-1 bg-gray-50 p-4 print:p-1 rounded border overflow-x-auto" style={{ marginBottom: '4px', padding: '2px 4px' }}>
                    <p className="font-semibold mb-2 print:mb-0.5 print:text-xs" style={{ marginBottom: '2px', fontSize: '8px' }}>Test Conditions:</p>
                    <table className="w-full border-2 border-black text-sm print:text-[9px] compact-table" style={{ fontSize: '11px', borderCollapse: 'collapse', borderSpacing: '0' }}>
                      <thead className="bg-gray-100">
                        <tr>
                          <th className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>FDD (cm)</th>
                          <th className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>kV</th>
                          <th className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>mA</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr className="text-center" style={{ height: 'auto', minHeight: '0', lineHeight: '1.0', padding: '0', margin: '0' }}>
                          <td className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>{testData.irradiationTime.testConditions.fcd || "-"}</td>
                          <td className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>{testData.irradiationTime.testConditions.kv || "-"}</td>
                          <td className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>{testData.irradiationTime.testConditions.ma || "-"}</td>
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
                        <th className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>Measured Time (sec)</th>
                        <th className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>% Error</th>
                        <th className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>Tolerance</th>
                        <th className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>Remarks</th>
                      </tr>
                    </thead>
                    <tbody>
                      {testData.irradiationTime.irradiationTimes.map((row: any, i: number) => {
                        const setNum = parseFloat(row.setTime);
                        const measNum = parseFloat(row.measuredTime);
                        const tolOp = testData.irradiationTime.tolerance?.operator || "<=";
                        const tolVal = parseFloat(testData.irradiationTime.tolerance?.value ?? "10");
                        let deviation = "-";
                        let pass = false;

                        if (!isNaN(setNum) && !isNaN(measNum) && setNum > 0) {
                          const err = Math.abs((measNum - setNum) / setNum * 100);
                          deviation = err.toFixed(2);
                          if (!isNaN(tolVal)) {
                            switch (tolOp) {
                              case ">":
                                pass = err > tolVal;
                                break;
                              case "<":
                                pass = err < tolVal;
                                break;
                              case ">=":
                                pass = err >= tolVal;
                                break;
                              case "<=":
                                pass = err <= tolVal;
                                break;
                              default:
                                pass = err <= tolVal;
                            }
                          }
                        }

                        return (
                          <tr key={i}>
                            <td className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>{row.setTime || "-"}</td>
                            <td className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>{row.measuredTime || "-"}</td>
                            <td className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>{deviation !== "-" ? `${deviation}%` : "-"}</td>
                            <td className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>Error {tolOp} {testData.irradiationTime.tolerance?.value || "10"}%</td>
                            <td className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>
                              <span className={pass ? "text-green-600" : deviation !== "-" ? "text-red-600" : ""}>{deviation !== "-" ? (pass ? "PASS" : "FAIL") : "-"}</span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {testData.irradiationTime.tolerance && (
                  <div className="bg-gray-50 p-4 print:p-1 rounded border" style={{ padding: '2px 4px', marginTop: '4px' }}>
                    <p className="text-sm print:text-[9px]" style={{ fontSize: '11px', margin: '2px 0' }}>
                      <strong>Tolerance:</strong> Error {testData.irradiationTime.tolerance.operator || "<="} {testData.irradiationTime.tolerance.value || "-"}%
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* 2. Accuracy of Operating Potential */}
            {testData.operatingPotential?.rows?.length > 0 && (
              <div className="mb-8 print:mb-2 print:break-inside-avoid test-section" style={{ marginBottom: '8px' }}>
                <h3 className="text-xl font-bold mb-6 print:mb-1 print:text-sm" style={{ marginBottom: '4px', fontSize: '12px' }}>{nextDetailedSectionNumber()}. Accuracy of Operating Potential (kVp)</h3>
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
                        <tr key={i} className="text-center">
                          <td className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>{row.appliedKvp || "-"}</td>
                          {row.measuredValues?.map((val: string, idx: number) => (
                            <td key={idx} className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>{val || "-"}</td>
                          ))}
                          <td className="border border-black p-2 print:p-1 font-semibold text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>{row.averageKvp || "-"}</td>
                          <td className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>
                            <span className={`inline-flex px-2 py-0.5 text-xs font-semibold rounded-full ${row.remarks === "Pass" || row.remarks === "PASS" ? "bg-green-100 text-green-800" : row.remarks === "Fail" || row.remarks === "FAIL" ? "bg-red-100 text-red-800" : "text-gray-500"}`}>
                              {row.remarks || "-"}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {(testData.operatingPotential.toleranceSign || testData.operatingPotential.toleranceValue || testData.operatingPotential.tolerance) && (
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
                        "-")} kVp
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* 5. Total Filtration */}
            {testData.totalFiltration && (() => {
              const tf = testData.totalFiltration;
              const ft = tf.filtrationTolerance || {};
              const specifiedAtKvp =
                tf.atKvp ||
                tf.appliedKvp ||
                tf.appliedKV ||
                tf.appliedKVp ||
                tf.kv ||
                tf.kVp ||
                tf.totalFiltration?.atKvp ||
                tf.totalFiltration?.appliedKvp ||
                tf.totalFiltration?.appliedKV ||
                tf.totalFiltration?.appliedKVp ||
                tf.totalFiltration?.kv ||
                tf.totalFiltration?.kVp ||
                "-";
              const measuredTfValue =
                tf.measuredTF ||
                tf.measured ||
                tf.required ||
                tf.totalFiltration?.measuredTF ||
                tf.totalFiltration?.measured ||
                tf.totalFiltration?.required ||
                "-";

              const measuredStr = String(measuredTfValue === "-" ? "" : measuredTfValue);
              const { remark: filtrationRemark, requiredMmAl: requiredTol } = evaluateTotalFiltrationPassFail(
                specifiedAtKvp === "-" ? "" : specifiedAtKvp,
                measuredStr,
                ft
              );

              return (
                <div className="mb-8 print:mb-2 print:break-inside-avoid test-section" style={{ marginBottom: '8px' }}>
                  <h3 className="text-xl font-bold mb-6 print:mb-1 print:text-sm" style={{ marginBottom: '4px', fontSize: '12px' }}>{nextDetailedSectionNumber()}. Total Filtration</h3>
                  <div className="border-2 border-black rounded overflow-hidden" style={{ marginTop: '4px' }}>
                    <table className="w-full border-collapse text-sm compact-table" style={{ fontSize: '11px' }}>
                      <tbody>
                        <tr>
                          <td className="border border-black font-semibold bg-gray-50 p-2 w-1/2 text-left" style={{ padding: '4px 8px' }}>Specified at kVp</td>
                          <td className="border border-black text-center p-2" style={{ padding: '4px 8px' }}>
                            {specifiedAtKvp !== "-" ? `${specifiedAtKvp} kVp` : "-"}
                          </td>
                        </tr>
                        <tr>
                          <td className="border border-black font-semibold bg-gray-50 p-2 text-left" style={{ padding: '4px 8px' }}>Measured Total Filtration</td>
                          <td className="border border-black text-center p-2" style={{ padding: '4px 8px' }}>
                            {measuredTfValue !== "-" ? `${measuredTfValue} mm Al` : "-"}
                          </td>
                        </tr>
                        <tr>
                          <td className="border border-black font-semibold bg-gray-50 p-2 text-left" style={{ padding: '4px 8px' }}>Required (Tolerance)</td>
                          <td className="border border-black text-center p-2" style={{ padding: '4px 8px' }}>
                            {!isNaN(requiredTol) ? `≥ ${requiredTol} mm Al` : "-"}
                          </td>
                        </tr>
                        <tr>
                          <td className="border border-black font-semibold bg-gray-50 p-2 text-left" style={{ padding: '4px 8px' }}>Result / Remarks</td>
                          <td className="border border-black text-center p-2 font-bold" style={{ padding: '4px 8px' }}>
                            <span className={filtrationRemark === "PASS" ? "text-green-600" : filtrationRemark === "FAIL" ? "text-red-600" : ""}>
                              {filtrationRemark}
                            </span>
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                  <div style={{ marginTop: '4px', fontSize: '10px', color: '#555' }}>
                    <span className="font-semibold">Tolerance criteria: </span>
                    {ft.forKvGreaterThan70 ?? "1.5"} mm Al for kV ≤ {ft.kvThreshold1 ?? "70"} |&nbsp;
                    {ft.forKvBetween70And100 ?? "2.0"} mm Al for {ft.kvThreshold1 ?? "70"} &lt; kV ≤ {ft.kvThreshold2 ?? "100"} |&nbsp;
                    {ft.forKvGreaterThan100 ?? "2.5"} mm Al for kV &gt; {ft.kvThreshold2 ?? "100"}
                  </div>
                </div>
              );
            })()}
            {/* 2.5. Total Filtration */}
            {/* {testData.totalFiltration && (testData.totalFiltration.measured != null || testData.totalFiltration.required != null) && (
              <div className="mb-8 print:mb-2 print:break-inside-avoid test-section" style={{ marginBottom: '8px' }}>
                <h3 className="text-xl font-bold mb-6 print:mb-1 print:text-sm" style={{ marginBottom: '4px', fontSize: '12px' }}>3. Total Filtration</h3>
                <div className="overflow-x-auto mb-6 print:mb-1" style={{ marginBottom: '4px' }}>
                  <table className="w-full border-2 border-black text-sm print:text-[9px] compact-table" style={{ fontSize: '11px', tableLayout: 'fixed', borderCollapse: 'collapse', borderSpacing: '0' }}>
                    <thead className="bg-gray-100">
                      <tr>
                        <th className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>At kVp</th>
                        <th className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>Measured (mm Al)</th>
                        <th className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>Required (mm Al)</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="text-center" style={{ height: 'auto', minHeight: '0', lineHeight: '1.0', padding: '0', margin: '0' }}>
                        <td className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>{testData.totalFiltration.atKvp ?? "-"}</td>
                        <td className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>{testData.totalFiltration.measured ?? "-"}</td>
                        <td className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>{testData.totalFiltration.required ?? "-"}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            )} */}

          </div>
        </ReportPage>

        <ReportPage>
          <div className="max-w-5xl mx-auto print:max-w-none" style={{ width: "100%", maxWidth: "none" }}>
  {/* 4. Linearity of mAs Loading */}
            {testData.linearityOfMaLoading?.table2Rows?.length > 0 && (() => {
              const rows = testData.linearityOfMaLoading.table2Rows;
              const maxMeas = Math.max(
                0,
                ...rows.map((r: any) => (Array.isArray(r.measuredOutputs) ? r.measuredOutputs.length : 0))
              );
              const rawSavedHeaders = Array.isArray(testData.linearityOfMaLoading.measurementHeaders)
                ? testData.linearityOfMaLoading.measurementHeaders
                : Array.isArray(testData.linearityOfMaLoading.measHeaders)
                  ? testData.linearityOfMaLoading.measHeaders
                  : [];
              const savedHeaders = rawSavedHeaders.map((h: any) => String(h ?? "").trim());
              const cleanedHeaders = savedHeaders.filter(Boolean);
              const measHeaders =
                maxMeas > 0 || cleanedHeaders.length > 0
                  ? Array.from({ length: Math.max(maxMeas, savedHeaders.length, cleanedHeaders.length) }, (_, i) =>
                      savedHeaders[i] || cleanedHeaders[i] || `Meas ${i + 1}`
                  )
                  : ["Meas 1", "Meas 2", "Meas 3"];
              const measCount = measHeaders.length;
              const tolerance = testData.linearityOfMaLoading.tolerance || "0.1";
              const table1 = Array.isArray(testData.linearityOfMaLoading.table1)
                ? testData.linearityOfMaLoading.table1?.[0]
                : testData.linearityOfMaLoading.table1;
              
              // Use saved hasTimer preference from report header
              const savedHasTimer = testData.hasTimer;
              const hasTime = table1?.time !== undefined && table1?.time !== null && String(table1?.time).trim() !== "";
              const timeStr = hasTime ? String(table1?.time).trim() : '';
              const timeVal = parseFloat(timeStr);
              const hasValidTime = timeStr !== '' && !isNaN(timeVal) && timeVal > 0;
              const hasMasShape = rows.some((row: any) => row.mAsRange || row.mAsApplied);
              
              // Use saved preference if available, otherwise calculate from data
              const isMaLinearity = savedHasTimer !== undefined && savedHasTimer !== null 
                ? savedHasTimer 
                : (hasValidTime && !hasMasShape);
              
              const xUnitLabel = isMaLinearity ? 'mGy/mA' : 'mGy/mAs';
              const linearityHeading = isMaLinearity
                ? "Linearity of mA Loading (Coefficient of Linearity)"
                : "Linearity of mAs Loading (Coefficient of Linearity)";

              const xResults = rows.map((row: any) => {
                const outputsArr = Array.isArray(row.measuredOutputs) ? row.measuredOutputs : [];
                const values = outputsArr.map((v: any) => parseFloat(String(v))).filter((n: number) => !isNaN(n) && n > 0);
                const avg = values.length > 0 ? values.reduce((a: number, b: number) => a + b, 0) / values.length : 0;
                const maLabel = String(row.mAsRange || row.mAsApplied || row.ma || "");
                const rangeMatch = maLabel.match(/(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)/);
                const ma =
                  rangeMatch
                    ? (parseFloat(rangeMatch[1]) + parseFloat(rangeMatch[2])) / 2
                    : parseFloat(maLabel) || parseFloat(row.ma) || 0;
                const mAs = hasValidTime && !hasMasShape && ma > 0 ? ma * timeVal : null;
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
              const isPassOverall = col <= parseFloat(tolerance);

              return (
                <div className="mb-16 print:mb-2 print:break-inside-avoid test-section" style={{ marginBottom: '8px' }}>
                  <h3 className="text-xl font-bold mb-6 print:mb-1 print:text-sm" style={{ marginBottom: '4px', fontSize: '12px' }}>{nextDetailedSectionNumber()}. {linearityHeading}</h3>

                  {/* Test Conditions Table */}
                  <div className="mb-4 print:mb-1">
                    <div className="overflow-x-auto mb-2 print:mb-1">
                      <table className="border-2 border-black text-sm print:text-[8px] compact-table" style={{ fontSize: '10px', tableLayout: 'fixed', borderCollapse: 'collapse', borderSpacing: '0', maxWidth: '350px' }}>
                        <thead className="bg-gray-100">
                          <tr className="bg-blue-50">
                            <th className="border border-black p-1 text-center font-bold" style={{ padding: '0px 2px', fontSize: '10px' }}>FDD (cm)</th>
                            <th className="border border-black p-1 text-center font-bold" style={{ padding: '0px 2px', fontSize: '10px' }}>kV</th>
                            {isMaLinearity && (
                              <th className="border border-black p-1 text-center font-bold" style={{ padding: '0px 2px', fontSize: '10px' }}>Time (Sec)</th>
                            )}
                          </tr>
                        </thead>
                        <tbody>
                          <tr className="text-center" style={{ height: 'auto', minHeight: '0', lineHeight: '1.0', padding: '0', margin: '0' }}>
                            <td className="border border-black p-1 text-center" style={{ padding: '0px 2px', fontSize: '10px' }}>{table1?.fcd || "-"}</td>
                            <td className="border border-black p-1 text-center" style={{ padding: '0px 2px', fontSize: '10px' }}>{table1?.kv || "-"}</td>
                            {isMaLinearity && (
                              <td className="border border-black p-1 text-center" style={{ padding: '0px 2px', fontSize: '10px' }}>{table1?.time || "-"}</td>
                            )}
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div className="overflow-x-auto mb-6 print:mb-1" style={{ marginBottom: '4px' }}>
                    <table className="w-full border-2 border-black text-sm print:text-[9px] compact-table pdf-safe-header-table" style={{ fontSize: '11px', borderCollapse: 'collapse', borderSpacing: '0' }}>
                      <thead className="bg-gray-100">
                        <tr style={{ height: '20px' }}>
                          <th rowSpan={2} className="border border-black text-center align-middle" style={{ padding: '0', fontSize: '11px', borderColor: '#000000', backgroundColor: '#f3f4f6', verticalAlign: 'middle' }}>
                            <div className="header-cell-simulated" style={{ fontWeight: 700, padding: '4px 2px' }}>
                              {isMaLinearity ? "mA Applied" : "mAs Range"}
                            </div>
                          </th>
                          <th colSpan={Math.max(measCount, 1)} className="border border-black text-center" style={{ padding: '0', fontSize: '11px', borderColor: '#000000', backgroundColor: '#f3f4f6' }}>
                            <div style={{ padding: '4px 2px', fontWeight: 700 }}>Output (mGy)</div>
                          </th>
                          <th rowSpan={2} className="border border-black text-center align-middle" style={{ padding: '0', fontSize: '11px', borderColor: '#000000', backgroundColor: '#f3f4f6', verticalAlign: 'middle' }}>
                            <div className="header-cell-simulated" style={{ fontWeight: 700, padding: '4px 2px' }}>Avg. Output (mGy)</div>
                          </th>
                          <th rowSpan={2} className="border border-black text-center font-bold bg-blue-50 align-middle" style={{ padding: '0', fontSize: '11px', borderColor: '#000000', verticalAlign: 'middle' }}>
                            <div className="header-cell-simulated" style={{ fontWeight: 700, padding: '4px 2px' }}>X ({xUnitLabel})</div>
                          </th>
                          <th rowSpan={2} className="border border-black text-center font-bold bg-yellow-50 align-middle" style={{ padding: '0', fontSize: '11px', borderColor: '#000000', verticalAlign: 'middle' }}>
                            <div className="header-cell-simulated" style={{ fontWeight: 700, padding: '4px 2px' }}>CoL</div>
                          </th>
                          <th rowSpan={2} className="border border-black text-center font-bold bg-green-50 align-middle" style={{ padding: '0', fontSize: '11px', borderColor: '#000000', verticalAlign: 'middle' }}>
                            <div className="header-cell-simulated" style={{ fontWeight: 700, padding: '4px 2px' }}>Remarks</div>
                          </th>
                        </tr>
                        <tr style={{ height: '20px' }}>
                          {measHeaders.map((h: string, idx: number) => (
                            <th key={idx} className="border border-black text-center" style={{ padding: '0', fontSize: '11px', borderColor: '#000000', backgroundColor: '#f3f4f6' }}>
                              <div style={{ padding: '4px 2px', fontWeight: 700 }}>{h || `Meas ${idx + 1}`}</div>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {xResults.map((res: any, i: number) => (
                          <tr key={i} className="text-center" style={{ height: 'auto', minHeight: '0', lineHeight: '1.0', padding: '0', margin: '0' }}>
                            <td className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 4px', fontSize: '11px', borderColor: '#000000' }}>
                              {res.row.mAsRange || res.row.mAsApplied || res.row.ma || "-"}
                            </td>
                            {Array.from({ length: measCount }).map((_, idx) => (
                              <td key={idx} className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 4px', fontSize: '11px', borderColor: '#000000' }}>
                                {res.row.measuredOutputs?.[idx] != null && String(res.row.measuredOutputs[idx]).trim() !== ""
                                  ? String(res.row.measuredOutputs[idx])
                                  : "-"}
                              </td>
                            ))}
                            <td className="border border-black p-2 print:p-1 text-center font-semibold" style={{ padding: '0px 4px', fontSize: '11px', borderColor: '#000000' }}>{res.avg > 0 ? res.avg.toFixed(3) : "-"}</td>
                            <td className="border border-black p-2 print:p-1 text-center font-bold" style={{ padding: '0px 4px', fontSize: '11px', borderColor: '#000000' }}>{res.x > 0 ? res.x.toFixed(4) : "-"}</td>
                            <td className="border border-black p-2 print:p-1 text-center font-bold align-middle bg-yellow-50" style={{ padding: '0px 4px', fontSize: '12px', borderColor: '#000000', verticalAlign: 'middle' }}>
                              {col > 0 ? col.toFixed(3) : "-"}
                            </td>
                            <td className="border border-black p-2 print:p-1 text-center font-bold align-middle bg-green-50" style={{ padding: '0px 4px', fontSize: '11px', borderColor: '#000000', verticalAlign: 'middle' }}>
                              <span className={isPassOverall ? "text-green-600" : "text-red-600"}>
                                {isPassOverall ? "Pass" : "Fail"}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Coefficient Detail Card */}
                  <div className="grid grid-cols-2 gap-4 mb-4">
                    <div className="bg-blue-50/30 border border-blue-100 p-3 print:p-1 rounded">
                      <p className="text-[11px] print:text-[8px] font-bold text-blue-800">Calculation Summary:</p>
                      <p className="text-[10px] print:text-[7px] text-gray-700 mt-1">
                        X<sub>max</sub> = <strong>{xMax > 0 ? xMax.toFixed(4) : "-"}</strong> | X<sub>min</sub> = <strong>{xMin > 0 ? xMin.toFixed(4) : "-"}</strong>
                      </p>
                      <p className="text-[10px] print:text-[7px] text-gray-700">
                        CoL = |X<sub>max</sub> - X<sub>min</sub>| / (X<sub>max</sub> + X<sub>min</sub>) = <strong>{col > 0 ? col.toFixed(3) : "-"}</strong>
                      </p>
                    </div>
                    <div className="bg-gray-50 p-3 print:p-1 rounded border flex flex-col justify-center">
                      <p className="text-sm print:text-[9px]" style={{ fontSize: '11px' }}>
                        <strong>Acceptance Criteria:</strong>
                      </p>
                      <p className="text-sm print:text-[9px]" style={{ fontSize: '11px' }}>
                        Coefficient of Linearity ≤ {tolerance}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* 3. Output Consistency */}
            {testData.outputConsistency?.outputRows?.length > 0 && (() => {
              const oc = testData.outputConsistency;
              const rows = oc.outputRows || [];
              const maxMeas = Math.max(
                0,
                ...rows.map((r: any) => (Array.isArray(r.outputs) ? r.outputs.length : 0))
              );
              const savedHeaders = Array.isArray(oc.measurementHeaders)
                ? oc.measurementHeaders.map((h: any) => String(h ?? "").trim()).filter(Boolean)
                : Array.isArray(oc.measHeaders)
                  ? oc.measHeaders.map((h: any) => String(h ?? "").trim()).filter(Boolean)
                  : [];
              const measHeaders =
                maxMeas > 0 || savedHeaders.length > 0
                  ? Array.from({ length: Math.max(maxMeas, savedHeaders.length) }, (_, i) =>
                      savedHeaders[i] || `Meas ${i + 1}`
                    )
                  : ["Meas 1", "Meas 2", "Meas 3"];

              return (
              <div className="mb-8 print:mb-2 print:break-inside-avoid test-section" style={{ marginBottom: '8px' }}>
                <h3 className="text-xl font-bold mb-6 print:mb-1 print:text-sm" style={{ marginBottom: '4px', fontSize: '12px' }}>{nextDetailedSectionNumber()}. Output Consistency</h3>
                {oc.ffd != null && (
                  <div className="mb-6 print:mb-1 bg-gray-50 p-4 print:p-1 rounded border overflow-x-auto" style={{ marginBottom: '4px', padding: '2px 4px' }}>
                    <p className="font-semibold mb-2 print:mb-0.5 print:text-xs" style={{ marginBottom: '2px', fontSize: '8px' }}>Test Conditions:</p>
                    <table className="w-full border-2 border-black text-sm print:text-[9px] compact-table" style={{ fontSize: '11px', borderCollapse: 'collapse', borderSpacing: '0' }}>
                      <thead className="bg-gray-100">
                        <tr>
                          <th className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>FDD (cm)</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr className="text-center">
                          <td className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>{oc.ffd || "-"}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                )}
                <div className="overflow-x-auto mb-6 print:mb-1" style={{ marginBottom: '4px' }}>
                  <table className="w-full border-2 border-black text-sm print:text-[9px] compact-table pdf-safe-header-table" style={{ fontSize: '11px', tableLayout: 'fixed', borderCollapse: 'collapse', borderSpacing: '0' }}>
                    <thead className="bg-gray-100">
                      <tr style={{ height: '20px' }}>
                        <th className="border border-black text-center align-middle" style={{ borderBottom: 'none', padding: '0', fontSize: '11px', borderColor: '#000000', backgroundColor: '#f3f4f6' }}>
                          <div className="header-cell-simulated" style={{ fontWeight: 700, padding: '4px 2px' }}>Applied kV</div>
                        </th>
                        <th className="border border-black text-center align-middle" style={{ borderBottom: 'none', padding: '0', fontSize: '11px', borderColor: '#000000', backgroundColor: '#f3f4f6' }}>
                          <div className="header-cell-simulated" style={{ fontWeight: 700, padding: '4px 2px' }}>mAs</div>
                        </th>
                        <th colSpan={measHeaders.length} className="border border-black text-center" style={{ padding: '0', fontSize: '11px', borderColor: '#000000', backgroundColor: '#f3f4f6' }}>
                          <div style={{ padding: '4px 2px', fontWeight: 700 }}>Radiation Output mGy</div>
                        </th>
                        <th className="border border-black text-center align-middle" style={{ borderBottom: 'none', padding: '0', fontSize: '11px', borderColor: '#000000', backgroundColor: '#f3f4f6' }}>
                          <div className="header-cell-simulated" style={{ fontWeight: 700, padding: '4px 2px' }}>Avg. (X)</div>
                        </th>
                        <th className="border border-black text-center align-middle" style={{ borderBottom: 'none', padding: '0', fontSize: '11px', borderColor: '#000000', backgroundColor: '#f3f4f6' }}>
                          <div className="header-cell-simulated" style={{ fontWeight: 700, padding: '4px 2px' }}>Coefficient of Variation CoV</div>
                        </th>
                        <th className="border border-black text-center align-middle" style={{ borderBottom: 'none', padding: '0', fontSize: '11px', borderColor: '#000000', backgroundColor: '#f3f4f6' }}>
                          <div className="header-cell-simulated" style={{ fontWeight: 700, padding: '4px 2px' }}>Remarks</div>
                        </th>
                      </tr>
                      <tr style={{ height: '20px' }}>
                        <th className="border border-black" style={{ borderTop: 'none', padding: '0', backgroundColor: '#f3f4f6', borderColor: '#000000' }}></th>
                        <th className="border border-black" style={{ borderTop: 'none', padding: '0', backgroundColor: '#f3f4f6', borderColor: '#000000' }}></th>
                        {measHeaders.map((h: string, idx: number) => (
                          <th key={idx} className="border border-black text-center" style={{ padding: '0', fontSize: '11px', borderColor: '#000000', backgroundColor: '#f3f4f6' }}>
                            <div style={{ padding: '4px 2px', fontWeight: 700 }}>{h || `Meas ${idx + 1}`}</div>
                          </th>
                        ))}
                        <th className="border border-black" style={{ borderTop: 'none', padding: '0', backgroundColor: '#f3f4f6', borderColor: '#000000' }}></th>
                        <th className="border border-black" style={{ borderTop: 'none', padding: '0', backgroundColor: '#f3f4f6', borderColor: '#000000' }}></th>
                        <th className="border border-black" style={{ borderTop: 'none', padding: '0', backgroundColor: '#f3f4f6', borderColor: '#000000' }}></th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((row: any, i: number) => {
                        const outputsArr = Array.isArray(row.outputs) ? row.outputs : [];
                        const outputVals = outputsArr.map((v: any) => (typeof v === 'object' && v != null && 'value' in v ? v.value : v));
                        const cells = Array.from({ length: measHeaders.length }, (_, idx) =>
                          outputVals[idx] != null && outputVals[idx] !== "" ? String(outputVals[idx]) : "-"
                        );
                        return (
                        <tr key={i} className="text-center">
                          <td className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>{row.kvp ?? row.kv ?? "-"}</td>
                          <td className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>{row.mas ?? row.mAs ?? "-"}</td>
                          {cells.map((val: string, idx: number) => (
                            <td key={idx} className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>{val}</td>
                          ))}
                          <td className="border border-black p-2 print:p-1 text-center font-bold" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>{row.mean ?? row.avg ?? "-"}</td>
                          <td className="border border-black p-2 print:p-1 text-center font-bold" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>
                            {(() => {
                              const covVal = row.cov ?? row.cv;
                              if (covVal != null && covVal !== "") return covVal;

                              const values: number[] = outputVals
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
                          <td className="border border-black p-2 print:p-1 text-center font-semibold" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>
                            <span className={row.remarks === "Pass" ? "text-green-600" : row.remarks === "Fail" ? "text-red-600" : ""}>
                              {row.remarks || "-"}
                            </span>
                          </td>
                        </tr>
                      );})}
                    </tbody>
                  </table>
                </div>
                {/* Tolerance Statement */}
                {oc.tolerance != null && (
                  <div className="bg-gray-50 p-4 print:p-1 rounded border" style={{ padding: '2px 4px', marginTop: '4px' }}>
                    <p className="text-sm print:text-[9px]" style={{ fontSize: '11px', margin: '2px 0' }}>
                      <strong>Acceptance Criteria:</strong> CoV {oc.tolerance?.operator ?? "<="} {oc.tolerance?.value ?? oc.tolerance ?? "0.05"}
                    </p>
                  </div>
                )}
              </div>
              );
            })()}

          


          </div>
        </ReportPage>

        <ReportPage>
          <div className="max-w-5xl mx-auto print:max-w-none" style={{ width: "100%", maxWidth: "none" }}>
            {/* 6. Radiation Leakage Test */}
            {testData.radiationLeakage?.leakageRows?.length > 0 && (
              <div className="mb-8 print:mb-2 print:break-inside-avoid test-section" style={{ marginBottom: '8px' }}>
                <h3 className="text-xl font-bold mb-6 print:mb-1 print:text-sm" style={{ marginBottom: '4px', fontSize: '12px' }}>{nextDetailedSectionNumber()}. Measurement of Radiation Leakage Level from X-ray Tube House</h3>
                
                {/* Table Layout */}
                <div className="overflow-x-auto mb-4 print:mb-1" style={{ marginBottom: '4px' }}>
                  <table className="w-full border-2 border-black text-sm print:text-[8px] compact-table leakage-measurements-table pdf-safe-header-table" style={{ fontSize: '10px', tableLayout: 'fixed', borderCollapse: 'collapse', borderSpacing: '0', width: '100%' }}>
                    <colgroup>
                      <col style={{ width: '15%' }} />
                      <col style={{ width: '8%' }} />
                      <col style={{ width: '8%' }} />
                      <col style={{ width: '8%' }} />
                      <col style={{ width: '8%' }} />
                      <col style={{ width: '8%' }} />
                      <col style={{ width: '8%' }} />
                      <col style={{ width: '13%' }} />
                      <col style={{ width: '13%' }} />
                      <col style={{ width: '11%' }} />
                    </colgroup>
                    <thead>
                      <tr style={{ height: '20px' }}>
                        <th rowSpan={2} className="border border-black text-center font-bold" style={{ backgroundColor: '#f9f9f9', color: '#000', padding: '0', fontSize: '10px', verticalAlign: 'middle' }}>
                          <div className="header-cell-simulated" style={{ fontWeight: 700 }}>Location</div>
                        </th>
                        <th colSpan={5} className="border border-black text-center font-bold" style={{ backgroundColor: '#f9f9f9', color: '#000', padding: '0', fontSize: '10px' }}>
                          <div style={{ padding: '4px 2px', fontWeight: 700 }}>Exposure Level (mGy)</div>
                        </th>
                        <th rowSpan={2} className="border border-black text-center font-bold" style={{ backgroundColor: '#f9f9f9', color: '#000', padding: '0', fontSize: '10px', verticalAlign: 'middle' }}>
                          <div className="header-cell-simulated" style={{ fontWeight: 700 }}>Max</div>
                        </th>
                        <th rowSpan={2} className="border border-black text-center font-bold" style={{ backgroundColor: '#f9f9f9', color: '#000', padding: '0', fontSize: '10px', verticalAlign: 'middle' }}>
                          <div className="header-cell-simulated" style={{ fontWeight: 700 }}>Result (mR in one hour)</div>
                        </th>
                        <th rowSpan={2} className="border border-black text-center font-bold" style={{ backgroundColor: '#f9f9f9', color: '#000', padding: '0', fontSize: '10px', verticalAlign: 'middle' }}>
                          <div className="header-cell-simulated" style={{ fontWeight: 700 }}>Result (mGy in one hour)</div>
                        </th>
                        <th rowSpan={2} className="border border-black text-center font-bold" style={{ backgroundColor: '#f9f9f9', color: '#000', padding: '0', fontSize: '10px', verticalAlign: 'middle' }}>
                          <div className="header-cell-simulated" style={{ fontWeight: 700 }}>Remarks</div>
                        </th>
                      </tr>
                      <tr style={{ height: '20px' }}>
                        {['Left', 'Right', 'Top', 'Up', 'Down'].map((h) => (
                          <th key={h} className="border border-black text-center font-bold" style={{ backgroundColor: '#f9f9f9', color: '#000', padding: '0', fontSize: '10px' }}>
                            <div style={{ padding: '4px 2px' }}>{h}</div>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {testData.radiationLeakage.leakageRows.map((row: any, i: number) => {
                        const toNum = (v: any): number => {
                          if (v == null || v === "") return NaN;
                          if (typeof v === "number") return v;
                          if (typeof v === "string") return parseFloat(v);
                          if (typeof v === "object" && "value" in v) return parseFloat((v as any).value);
                          return NaN;
                        };
                        const pickNum = (...vals: any[]): number => {
                          for (const val of vals) {
                            const n = toNum(val);
                            if (Number.isFinite(n)) return n;
                          }
                          return NaN;
                        };
                        const maValue = pickNum(
                          testData.radiationLeakage.ma,
                          testData.radiationLeakage.mA,
                          testData.radiationLeakage.settings?.[0]?.ma,
                          testData.radiationLeakage.settings?.[0]?.mA,
                          testData.radiationLeakage.settings?.[0]?.appliedCurrent,
                          testData.radiationLeakage.measurementSettings?.[0]?.ma,
                          testData.radiationLeakage.measurementSettings?.[0]?.mA,
                          testData.radiationLeakage.measurementSettings?.[0]?.appliedCurrent
                        );
                        const workloadValue = pickNum(testData.radiationLeakage.workload, 0);
                        const unit = row.unit || "mGy/h";
                        const values = [row.left, row.right, row.top, row.up, row.down, row.front, row.back]
                          .map((v: any) => parseFloat(v) || 0)
                          .filter((v: number) => v > 0);
                        const parsedMax = parseFloat(String(row.max ?? ""));
                        const rowMax = !isNaN(parsedMax) && parsedMax > 0
                          ? parsedMax
                          : values.length > 0
                            ? Math.max(...values)
                            : 0;

                        let calculatedMR = "—";
                        let calculatedMGy = "—";
                        let remark = row.remark || "—";

                        if (rowMax > 0 && maValue > 0 && workloadValue > 0) {
                          // Same as generate: default mGy/h → convert to mR/hr first
                          const exposureLevelMR = unit === "mGy/h" || !unit ? rowMax * 114 : rowMax;
                          const resMR = (workloadValue * exposureLevelMR) / (60 * maValue);
                          calculatedMR = resMR.toFixed(3);
                          calculatedMGy = (resMR / 114).toFixed(4);
                          const tolVal = parseFloat(testData.radiationLeakage.toleranceValue || testData.radiationLeakage.tolerance || "1") || 1;
                          const op = String(testData.radiationLeakage.toleranceOperator || "less than").trim().toLowerCase();
                          const mgy = resMR / 114;
                          const scale = 10_000;
                          const mi = Math.round(mgy * scale);
                          const ti = Math.round(tolVal * scale);
                          if (op === ">" || op === "greater than" || op === "gt") remark = mi > ti ? "Pass" : "Fail";
                          else if (op === "=" || op === "==" || op === "equals" || op === "equal to") remark = mi === ti ? "Pass" : "Fail";
                          else remark = mi < ti ? "Pass" : "Fail";
                        }

                        return (
                          <tr key={i} className="text-center" style={{ height: 'auto', minHeight: '0', lineHeight: '1.0', padding: '0', margin: '0' }}>
                            <td className="border border-black p-1 text-center font-medium" style={{ padding: '0px 2px', fontSize: '10px' }}>{row.location || "-"}</td>
                            <td className="border border-black p-1 text-center" style={{ padding: '0px 2px', fontSize: '10px' }}>{row.left || "-"}</td>
                            <td className="border border-black p-1 text-center" style={{ padding: '0px 2px', fontSize: '10px' }}>{row.right || "-"}</td>
                            <td className="border border-black p-1 text-center" style={{ padding: '0px 2px', fontSize: '10px' }}>{row.top || "-"}</td>
                            <td className="border border-black p-1 text-center" style={{ padding: '0px 2px', fontSize: '10px' }}>{row.up || "-"}</td>
                            <td className="border border-black p-1 text-center" style={{ padding: '0px 2px', fontSize: '10px' }}>{row.down || "-"}</td>
                            <td className="border border-black p-1 text-center" style={{ padding: '0px 2px', fontSize: '10px' }}>{rowMax > 0 ? rowMax.toFixed(3) : row.max || "-"}</td>
                            <td className="border border-black p-1 text-center font-semibold" style={{ padding: '0px 2px', fontSize: '10px' }}>{calculatedMR}</td>
                            <td className="border border-black p-1 text-center font-semibold" style={{ padding: '0px 2px', fontSize: '10px' }}>{calculatedMGy}</td>
                            <td className="border border-black p-1 text-center font-semibold text-xs" style={{ padding: '0px 2px', fontSize: '10px' }}>
                              <span className={remark === "Pass" || remark === "PASS" ? "text-green-600 font-bold" : remark === "Fail" || remark === "FAIL" ? "text-red-600 font-bold" : ""}>
                                {remark}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Calculation and Summary Blocks */}
                {(() => {
                  const toNum = (v: any): number => {
                    if (v == null || v === "") return NaN;
                    if (typeof v === "number") return v;
                    if (typeof v === "string") return parseFloat(v);
                    if (typeof v === "object" && "value" in v) return parseFloat((v as any).value);
                    return NaN;
                  };
                  const pickNum = (...vals: any[]): number => {
                    for (const val of vals) {
                      const n = toNum(val);
                      if (Number.isFinite(n)) return n;
                    }
                    return NaN;
                  };
                  const maValue = pickNum(
                    testData.radiationLeakage.ma,
                    testData.radiationLeakage.mA,
                    testData.radiationLeakage.settings?.[0]?.ma,
                    testData.radiationLeakage.settings?.[0]?.mA,
                    testData.radiationLeakage.settings?.[0]?.appliedCurrent,
                    testData.radiationLeakage.measurementSettings?.[0]?.ma,
                    testData.radiationLeakage.measurementSettings?.[0]?.mA,
                    testData.radiationLeakage.measurementSettings?.[0]?.appliedCurrent
                  );
                  const workloadValue = pickNum(testData.radiationLeakage.workload, 0);

                  const getSummaryForLocation = (match: (loc: string) => boolean) => {
                    const row = testData.radiationLeakage.leakageRows.find((m: any) => match(String(m.location || "").toLowerCase()));
                    if (!row) return null;
                    const unit = row.unit || "mGy/h";
                    const l = parseFloat(row.left || "0");
                    const r = parseFloat(row.right || "0");
                    const t = parseFloat(row.top || "0");
                    const u = parseFloat(row.up || "0");
                    const d = parseFloat(row.down || "0");
                    const f = parseFloat(row.front || "0");
                    const b = parseFloat(row.back || "0");

                    const values = [l, r, t, u, d, f, b].filter(v => v > 0);
                    const parsedMax = parseFloat(String(row.max ?? ""));
                    const rowMax = !isNaN(parsedMax) && parsedMax > 0
                      ? parsedMax
                      : values.length > 0
                        ? Math.max(...values)
                        : 0;
                    const exposureLevelMR = unit === "mGy/h" || !unit ? rowMax * 114 : rowMax;
                    if (!(exposureLevelMR > 0 && maValue > 0 && workloadValue > 0)) return null;
                    const resMR = (workloadValue * exposureLevelMR) / (60 * maValue);
                    const resMGy = resMR / 114;
                    return { rowMax, exposureLevelMR, resMR, resMGy, unit };
                  };

                  const tubeSummary = getSummaryForLocation((loc) => loc.includes("tube") && !loc.includes("collimator"));
                  const collimatorSummary = getSummaryForLocation((loc) => loc.includes("collimator"));

                  return (
                    <div className="space-y-4 print:space-y-1">
                      {/* Formula Block */}
                      <div className="bg-gray-50 p-4 print:p-1 rounded border border-gray-200">
                        <p className="text-sm print:text-[10px] font-bold mb-2 print:mb-1">Calculation Formula:</p>
                        <div className="bg-white p-3 print:p-1 border border-dashed border-gray-400 text-center font-mono text-sm print:text-[10px]">
                          Maximum Leakage (mR in one hour) = (Workload × Max Exposure mR/hr) / (60 × mA)
                        </div>
                        <p className="text-[10px] print:text-[8px] mt-2 text-gray-600 italic">
                          Where: Workload = {Number.isFinite(workloadValue) ? workloadValue : "-"} mA in one hour | mA = {Number.isFinite(maValue) && maValue > 0 ? maValue : "-"} | 1 mGy = 114 mR
                        </p>
                      </div>

                      {/* Summary Blocks */}
                      <div className="grid grid-cols-2 gap-4 print:gap-1">
                        {tubeSummary && (
                          <div className="border border-blue-200 rounded p-3 print:p-1 bg-blue-50/30">
                            <p className="font-bold text-xs print:text-[9px] text-blue-800 mb-2">Tube Housing Summary:</p>
                            <div className="text-[11px] print:text-[8px] space-y-1">
                              <p>Max Measured: <strong>{tubeSummary.rowMax} {tubeSummary.unit}</strong></p>
                              {tubeSummary.unit === 'mGy/h' && <p className="text-[10px] italic">({tubeSummary.rowMax} × 114 = {tubeSummary.exposureLevelMR.toFixed(2)} mR/hr)</p>}
                              <p>Result: ({workloadValue} × {tubeSummary.exposureLevelMR.toFixed(3)}) / (60 × {maValue}) = <strong>{tubeSummary.resMR.toFixed(3)} mR</strong></p>
                              <p>In mGy: {tubeSummary.resMR.toFixed(3)} / 114 = <span className="font-bold text-blue-700">{tubeSummary.resMGy.toFixed(4)} mGy</span></p>
                            </div>
                          </div>
                        )}
                        {collimatorSummary && (
                          <div className="border border-indigo-200 rounded p-3 print:p-1 bg-indigo-50/30">
                            <p className="font-bold text-xs print:text-[9px] text-indigo-800 mb-2">Collimator Summary:</p>
                            <div className="text-[11px] print:text-[8px] space-y-1">
                              <p>Max Measured: <strong>{collimatorSummary.rowMax} {collimatorSummary.unit}</strong></p>
                              {collimatorSummary.unit === 'mGy/h' && <p className="text-[10px] italic">({collimatorSummary.rowMax} × 114 = {collimatorSummary.exposureLevelMR.toFixed(2)} mR/hr)</p>}
                              <p>Result: ({workloadValue} × {collimatorSummary.exposureLevelMR.toFixed(3)}) / (60 × {maValue}) = <strong>{collimatorSummary.resMR.toFixed(3)} mR</strong></p>
                              <p>In mGy: {collimatorSummary.resMR.toFixed(3)} / 114 = <span className="font-bold text-indigo-700">{collimatorSummary.resMGy.toFixed(4)} mGy</span></p>
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Tolerance Narrative */}
                      <div className="bg-blue-50 p-4 print:p-1 border-l-4 border-blue-500 rounded-r">
                        <p className="text-[11px] print:text-[8px] leading-relaxed">
                          <strong>Note:</strong> The maximum leakage radiation from the X-ray tube housing and collimator, measured at a distance of 1 meter from the focus, averaged over an area of 100 cm², shall not exceed 1.0 mGy in one hour when the tube is operated at its maximum rated continuous filament current at the maximum rated tube potential.
                        </p>
                      </div>
                    </div>
                  );
                })()}
              </div>
            )}

          </div>
        </ReportPage>

        <ReportPage>
          <div className="max-w-5xl mx-auto print:max-w-none" style={{ width: "100%", maxWidth: "none" }}>
            {/* 6. Radiation Protection Survey */}
            {testData.radiationSurvey?.locations?.length > 0 && (
              <div className="mb-8 print:mb-2 print:break-inside-avoid test-section" style={{ marginBottom: '8px' }}>
                <h3 className="text-xl font-bold mb-6 print:mb-1 print:text-sm" style={{ marginBottom: '4px', fontSize: '12px' }}>{nextDetailedSectionNumber()}. Details of Radiation Protection Survey</h3>

                {/* 1. Survey Details */}
                <div className="mb-6 print:mb-1" style={{ marginBottom: '4px' }}>
                  <h4 className="text-lg font-semibold mb-4 print:mb-1 print:text-xs" style={{ marginBottom: '4px', fontSize: '10px' }}>Survey Details</h4>
                  <div className="overflow-x-auto">
                    <table className="w-full border-2 border-black text-sm print:text-[10px] compact-table" style={{ fontSize: '11px', borderCollapse: 'collapse', borderSpacing: '0' }}>
                      <tbody>
                        <tr style={{ height: 'auto', minHeight: '0', lineHeight: '1.0', padding: '0', margin: '0' }}>
                          <td className="border border-black p-3 print:p-1 font-semibold w-1/2" style={{ padding: '0px 1px', fontSize: '11px', borderColor: '#000000', textAlign: 'left' }}>Date of Radiation Protection Survey</td>
                          <td className="border border-black p-3 print:p-1" style={{ padding: '0px 1px', fontSize: '11px', borderColor: '#000000' }}>{formatDate(report?.qaTestSubmittedAt || testData.radiationSurvey.surveyDate || "") || "-"}</td>
                        </tr>
                        <tr style={{ height: 'auto', minHeight: '0', lineHeight: '1.0', padding: '0', margin: '0' }}>
                          <td className="border border-black p-3 print:p-1 font-semibold" style={{ padding: '0px 1px', fontSize: '11px', borderColor: '#000000', textAlign: 'left' }}>Whether Radiation Survey Meter used for the Survey has Valid Calibration Certificate</td>
                          <td className="border border-black p-3 print:p-1 font-semibold" style={{ padding: '0px 1px', fontSize: '11px', borderColor: '#000000' }}>{testData.radiationSurvey.hasValidCalibration || "-"}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* 2. Equipment Setting */}
                <div className="mb-6 print:mb-1" style={{ marginBottom: '4px' }}>
                  <h4 className="text-lg font-semibold mb-4 print:mb-1 print:text-xs" style={{ marginBottom: '4px', fontSize: '10px' }}>Equipment Setting</h4>
                  <div className="overflow-x-auto">
                    <table className="w-full border-2 border-black text-sm print:text-[10px] compact-table" style={{ fontSize: '11px', borderCollapse: 'collapse', borderSpacing: '0' }}>
                      <tbody>
                        <tr style={{ height: 'auto', minHeight: '0', lineHeight: '1.0', padding: '0', margin: '0' }}>
                          <td className="border border-black p-3 print:p-1 font-semibold w-1/2" style={{ padding: '0px 1px', fontSize: '11px', borderColor: '#000000', textAlign: 'left' }}>Applied Current (mA)</td>
                          <td className="border border-black p-3 print:p-1" style={{ padding: '0px 1px', fontSize: '11px', borderColor: '#000000' }}>{testData.radiationSurvey.appliedCurrent || "-"}</td>
                        </tr>
                        <tr style={{ height: 'auto', minHeight: '0', lineHeight: '1.0', padding: '0', margin: '0' }}>
                          <td className="border border-black p-3 print:p-1 font-semibold" style={{ padding: '0px 1px', fontSize: '11px', borderColor: '#000000', textAlign: 'left' }}>Applied Voltage (kV)</td>
                          <td className="border border-black p-3 print:p-1" style={{ padding: '0px 1px', fontSize: '11px', borderColor: '#000000' }}>{testData.radiationSurvey.appliedVoltage || "-"}</td>
                        </tr>
                        <tr style={{ height: 'auto', minHeight: '0', lineHeight: '1.0', padding: '0', margin: '0' }}>
                          <td className="border border-black p-3 print:p-1 font-semibold" style={{ padding: '0px 1px', fontSize: '11px', borderColor: '#000000', textAlign: 'left' }}>Exposure Time (s)</td>
                          <td className="border border-black p-3 print:p-1" style={{ padding: '0px 1px', fontSize: '11px', borderColor: '#000000' }}>{testData.radiationSurvey.exposureTime || "-"}</td>
                        </tr>
                        <tr style={{ height: 'auto', minHeight: '0', lineHeight: '1.0', padding: '0', margin: '0' }}>
                          <td className="border border-black p-3 print:p-1 font-semibold" style={{ padding: '0px 1px', fontSize: '11px', borderColor: '#000000', textAlign: 'left' }}>Workload (mA min/week)</td>
                          <td className="border border-black p-3 print:p-1" style={{ padding: '0px 1px', fontSize: '11px', borderColor: '#000000' }}>{testData.radiationSurvey.workload || "-"}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* 3. Measured Maximum Radiation Levels */}
                <div className="mb-6 print:mb-1" style={{ marginBottom: '4px' }}>
                  <h4 className="text-lg font-semibold mb-4 print:mb-1 print:text-[10px]" style={{ marginBottom: '2px', fontSize: '11px' }}>Measured Maximum Radiation Levels (mR/hr) at different Locations</h4>
                  <div className="overflow-x-auto mb-6 print:mb-1" style={{ marginBottom: '4px' }}>
                    <table className="w-full border-2 border-black text-sm print:text-[9px] compact-table" style={{ fontSize: '11px', tableLayout: 'fixed', borderCollapse: 'collapse', borderSpacing: '0' }}>
                      <thead className="bg-gray-100">
                        <tr>
                          <th className="border border-black p-2 print:p-1 text-left" style={{ padding: '0px 4px', fontSize: '11px', lineHeight: '1.0', borderColor: '#000000' }}>Location</th>
                          <th className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 4px', fontSize: '11px', lineHeight: '1.0', borderColor: '#000000', textAlign: 'center' }}>Max. Radiation Level</th>
                          <th className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 4px', fontSize: '11px', lineHeight: '1.0', borderColor: '#000000', textAlign: 'center' }}>Result</th>
                          <th className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 4px', fontSize: '11px', lineHeight: '1.0', borderColor: '#000000', textAlign: 'center' }}>Remarks</th>
                        </tr>
                      </thead>
                      <tbody>
                        {testData.radiationSurvey.locations.map((loc: any, i: number) => (
                          <tr key={i} className="text-center" style={{ height: 'auto', minHeight: '0', lineHeight: '1.0', padding: '0', margin: '0' }}>
                            <td className="border border-black p-2 print:p-1 text-left" style={{ padding: '0px 4px', fontSize: '11px', borderColor: '#000000' }}>{loc.location || "-"}</td>
                            <td className="border border-black p-2 print:p-1" style={{ padding: '0px 4px', fontSize: '11px', borderColor: '#000000' }}>{loc.mRPerHr ? `${loc.mRPerHr} mR/hr` : "-"}</td>
                            <td className="border border-black p-2 print:p-1" style={{ padding: '0px 4px', fontSize: '11px', borderColor: '#000000' }}>{loc.mRPerWeek ? `${loc.mRPerWeek} mR/week` : "-"}</td>
                            <td className="border border-black p-2 print:p-1" style={{ padding: '0px 4px', fontSize: '11px', borderColor: '#000000' }}>
                              <span className={loc.result === "PASS" || loc.result === "Pass" ? "text-green-600 font-semibold" : loc.result === "FAIL" || loc.result === "Fail" ? "text-red-600 font-semibold" : ""}>
                                {loc.result || "-"}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* 4. Calculation Formula */}
                <div className="mb-6 print:mb-1" style={{ marginBottom: '4px' }}>
                  <h4 className="text-lg font-semibold mb-4 print:mb-1 print:text-[10px]" style={{ marginBottom: '2px', fontSize: '11px' }}>Calculation Formula</h4>
                  <div className="overflow-x-auto mb-6 print:mb-1" style={{ marginBottom: '4px' }}>
                    <table className="w-full border-2 border-black text-sm print:text-[9px] compact-table" style={{ fontSize: '11px', borderCollapse: 'collapse', borderSpacing: '0' }}>
                      <tbody>
                        <tr>
                          <td className="border border-black p-3 print:p-1 bg-gray-50 text-center" style={{ padding: '4px', fontSize: '11px', lineHeight: '1.2', borderColor: '#000000', textAlign: 'center' }}>
                            <strong>Maximum Radiation level/week (mR/wk) = Work Load X Max. Radiation Level (mR/hr) / (60 X mA used for measurement)</strong>
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* 5. Summary of Maximum Radiation Level/week */}
                {testData.radiationSurvey.locations?.length > 0 && (() => {
                  const workerLocs = testData.radiationSurvey.locations.filter((loc: any) => loc.category === "worker");
                  const publicLocs = testData.radiationSurvey.locations.filter((loc: any) => loc.category === "public");

                  const maxWorkerLocation = workerLocs.reduce((max: any, loc: any) => {
                    const maxVal = parseFloat(max.mRPerWeek) || 0;
                    const locVal = parseFloat(loc.mRPerWeek) || 0;
                    return locVal > maxVal ? loc : max;
                  }, workerLocs[0] || { mRPerHr: '', location: '', mRPerWeek: '0' });

                  const maxPublicLocation = publicLocs.reduce((max: any, loc: any) => {
                    const maxVal = parseFloat(max.mRPerWeek) || 0;
                    const locVal = parseFloat(loc.mRPerWeek) || 0;
                    return locVal > maxVal ? loc : max;
                  }, publicLocs[0] || { mRPerHr: '', location: '', mRPerWeek: '0' });

                  const maxWorkerWeekly = Math.max(...workerLocs.map((r: any) => parseFloat(r.mRPerWeek) || 0), 0).toFixed(3);
                  const maxPublicWeekly = Math.max(...publicLocs.map((r: any) => parseFloat(r.mRPerWeek) || 0), 0).toFixed(3);
                  const workerResult = parseFloat(maxWorkerWeekly) > 0 && parseFloat(maxWorkerWeekly) <= 40 ? "Pass" : parseFloat(maxWorkerWeekly) > 40 ? "Fail" : "";
                  const publicResult = parseFloat(maxPublicWeekly) > 0 && parseFloat(maxPublicWeekly) <= 2 ? "Pass" : parseFloat(maxPublicWeekly) > 2 ? "Fail" : "";

                  return (
                    <div className="mb-6 print:mb-1" style={{ marginBottom: '4px' }}>
                      <h4 className="text-lg font-semibold mb-4 print:mb-1 print:text-[10px]" style={{ marginBottom: '2px', fontSize: '11px' }}>Summary of Maximum Radiation Level/week (mR/wk)</h4>
                      <div className="overflow-x-auto mb-6 print:mb-1" style={{ marginBottom: '4px' }}>
                        <table className="w-full border-2 border-black text-sm print:text-[9px] compact-table" style={{ fontSize: '11px', tableLayout: 'fixed', borderCollapse: 'collapse', borderSpacing: '0' }}>
                          <thead className="bg-gray-100">
                            <tr>
                              <th className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', borderColor: '#000000', textAlign: 'center' }}>Category</th>
                              <th className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', borderColor: '#000000', textAlign: 'center' }}>Result</th>
                              <th className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', borderColor: '#000000', textAlign: 'center' }}>Remarks</th>
                            </tr>
                          </thead>
                          <tbody>
                            <tr className="text-center" style={{ height: 'auto', minHeight: '0', lineHeight: '1.0', padding: '0', margin: '0' }}>
                              <td className="border border-black p-2 print:p-1 font-semibold text-center" style={{ padding: '0px 1px', fontSize: '11px', borderColor: '#000000', textAlign: 'center' }}>For Radiation Worker</td>
                              <td className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', borderColor: '#000000', textAlign: 'center' }}>{maxWorkerWeekly || "0.000"} mR/week</td>
                              <td className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', borderColor: '#000000', textAlign: 'center' }}>
                                <span className={workerResult === "Pass" ? "text-green-600 font-semibold" : workerResult === "Fail" ? "text-red-600 font-semibold" : ""}>
                                  {workerResult || "-"}
                                </span>
                              </td>
                            </tr>
                            <tr className="text-center" style={{ height: 'auto', minHeight: '0', lineHeight: '1.0', padding: '0', margin: '0' }}>
                              <td className="border border-black p-2 print:p-1 font-semibold text-center" style={{ padding: '0px 1px', fontSize: '11px', borderColor: '#000000', textAlign: 'center' }}>For Public</td>
                              <td className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', borderColor: '#000000', textAlign: 'center' }}>{maxPublicWeekly || "0.000"} mR/week</td>
                              <td className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', borderColor: '#000000', textAlign: 'center' }}>
                                <span className={publicResult === "Pass" ? "text-green-600 font-semibold" : publicResult === "Fail" ? "text-red-600 font-semibold" : ""}>
                                  {publicResult || "-"}
                                </span>
                              </td>
                            </tr>
                          </tbody>
                        </table>
                      </div>

                      {/* Calculation Detail Cards */}
                      <div className="mt-4 print:mt-1 grid grid-cols-1 gap-2">
                        {maxWorkerLocation.mRPerHr && parseFloat(maxWorkerLocation.mRPerHr) > 0 && (
                          <div className="bg-blue-50/30 border border-blue-100 p-3 print:p-1 rounded">
                            <p className="text-[11px] print:text-[8px] font-bold text-blue-800 mb-1">Calculation for Max. Radiation Level/week (Radiation Worker):</p>
                            <p className="text-[10px] print:text-[7px] text-gray-700">
                              Location: <strong>{maxWorkerLocation.location}</strong> | Max. Level: {maxWorkerLocation.mRPerHr} mR/hr
                            </p>
                            <p className="text-[10px] print:text-[7px] text-gray-700 mt-1">
                              Result: ({testData.radiationSurvey.workload || '0'} mA·min/wk × {maxWorkerLocation.mRPerHr}) / (60 × {testData.radiationSurvey.appliedCurrent || '0'} mA) = <span className="font-bold">{maxWorkerWeekly} mR/week</span>
                            </p>
                          </div>
                        )}
                        {maxPublicLocation.mRPerHr && parseFloat(maxPublicLocation.mRPerHr) > 0 && (
                          <div className="bg-indigo-50/30 border border-indigo-100 p-3 print:p-1 rounded">
                            <p className="text-[11px] print:text-[8px] font-bold text-indigo-800 mb-1">Calculation for Max. Radiation Level/week (Public):</p>
                            <p className="text-[10px] print:text-[7px] text-gray-700">
                              Location: <strong>{maxPublicLocation.location}</strong> | Max. Level: {maxPublicLocation.mRPerHr} mR/hr
                            </p>
                            <p className="text-[10px] print:text-[7px] text-gray-700 mt-1">
                              Result: ({testData.radiationSurvey.workload || '0'} mA·min/wk × {maxPublicLocation.mRPerHr}) / (60 × {testData.radiationSurvey.appliedCurrent || '0'} mA) = <span className="font-bold">{maxPublicWeekly} mR/week</span>
                            </p>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })()}

                {/* 6. Permissible Limit */}
                <div className="mb-6 print:mb-1" style={{ marginBottom: '4px' }}>
                  <h4 className="text-lg font-semibold mb-4 print:mb-1 print:text-[10px]" style={{ marginBottom: '2px', fontSize: '11px' }}>Permissible Limit</h4>
                  <div className="overflow-x-auto">
                    <table className="w-full border-2 border-black text-sm print:text-[10px] compact-table" style={{ fontSize: '11px', borderCollapse: 'collapse', borderSpacing: '0' }}>
                      <tbody>
                        <tr style={{ height: 'auto', minHeight: '0', lineHeight: '1.0', padding: '0', margin: '0' }}>
                          <td className="border border-black p-3 print:p-1 font-semibold w-1/2 text-left" style={{ padding: '0px 4px', fontSize: '11px', borderColor: '#000000', textAlign: 'left' }}>For location of Radiation Worker</td>
                          <td className="border border-black p-3 print:p-1 text-center" style={{ padding: '0px 4px', fontSize: '11px', borderColor: '#000000', textAlign: 'center' }}>20 mSv in a year (40 mR/week)</td>
                        </tr>
                        <tr style={{ height: 'auto', minHeight: '0', lineHeight: '1.0', padding: '0', margin: '0' }}>
                          <td className="border border-black p-3 print:p-1 font-semibold text-left" style={{ padding: '0px 4px', fontSize: '11px', borderColor: '#000000', textAlign: 'left' }}>For Location of Member of Public</td>
                          <td className="border border-black p-3 print:p-1 text-center" style={{ padding: '0px 4px', fontSize: '11px', borderColor: '#000000', textAlign: 'center' }}>1 mSv in a year (2mR/week)</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* No data fallback */}
            {Object.values(testData).every(v => !v) && (
              <p className="text-center text-xl text-gray-500 mt-32">
                No test results available yet.
              </p>
            )}
          </div>
        </ReportPage>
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
        .header-cell-simulated {
          padding-top: 5px;
          padding-bottom: 0px;
        }
        .is-generating-pdf .header-cell-simulated {
          padding-top: 0px;
        }
        .is-generating-pdf .pdf-safe-header-table th,
        .is-generating-pdf .leakage-measurements-table th {
          padding-top: 0 !important;
          padding-bottom: 0 !important;
          vertical-align: middle !important;
          overflow: visible !important;
        }
        .is-generating-pdf .pdf-safe-header-table th .header-cell-simulated,
        .is-generating-pdf .pdf-safe-header-table th > div,
        .is-generating-pdf .leakage-measurements-table th .header-cell-simulated,
        .is-generating-pdf .leakage-measurements-table th > div {
          position: relative;
          z-index: 1;
          line-height: 1.2;
          white-space: normal;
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

export default ViewServiceReportCBCT;