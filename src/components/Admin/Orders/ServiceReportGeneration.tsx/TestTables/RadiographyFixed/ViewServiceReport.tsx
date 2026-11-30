// src/components/reports/ViewServiceReportRadiographyFixed.tsx
import React, { useEffect, useState } from "react";
import { displayNumeric } from "../shared/mainTestTableDisplay";
import { useSearchParams } from "react-router-dom";
import {
  getAssignedToolsForEngineerByMachine,
  getDetails,
  getReportHeaderForRadiographyFixed,
  getTools,
  saveReportPdfForRadiographyFixed,
} from "../../../../../../api";
import { generatePDF } from "../../../../../../utils/generatePDF";
import {
  EmbeddedViewReportPdfProps,
  
  getEmbeddedReportContentId,
  saveGeneratedReportPdfToDb,
  useEmbeddedReportPdfAutoSave,
} from "../shared/embeddedViewReportPdf";
import { formatCentralBeamObservedTilt } from "../centralBeamTiltDisplay";
import MainTestTableForRadiographyFixed, {
  generateRadiographySummaryRows,
  resolveOperatingPotentialTolerance,
} from "./MainTestTableForRadiographyFixed";
import { ReportPdfPageHeader } from "./component/Header";
import { ReportPdfPageFooter } from "./component/Footer";
import { ReportPdfPageFooterEnd } from "./component/FooterEnd";
import { ReportPdfPageNoteQR } from "./component/NoteQR";
import { ReportPdfPageDeclaration } from "./component/Declaration";
import { evaluateTotalFiltrationPassFail } from "./totalFiltrationPassFail";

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

export interface Note {
  slNo: string;
  text: string;
}

export interface ReportData {
  customerName: string;
  address: string;
  city?: string;
  hospitalName?: string;
  fullAddress?: string;
  leadOwner?: any;
  manufacturerName?: string;
  leadOwnerType?: string;
  leadOwnerRole?: string;
  leadOwnerName?: string;
  srfNumber: string;
  srfDate: string;
  reportULRNumber?: string;
  testReportNumber: string;
  issueDate: string;
  nomenclature: string;
  make: string;
  model: string;
  slNumber: string;
  condition: string;
  testingProcedureNumber: string;
  engineerNameRPId: string;
  rpId: string;
  pages: string;
  testDate: string;
  testDueDate: string;
  duration?: string;
  location: string;
  temperature: string;
  humidity: string;
  hasTimer?: boolean | null;
  toolsUsed?: Tool[];
  notes?: Note[];
  qrCode?: string;
  engineerId?: string;
  reportStatus?: string;
  category: string;
  authorizedSignatoryName?: string;
  authorizedSignatorySignature?: string;
  AccuracyOfIrradiationTimeRadiographyFixed?: any;
  accuracyOfOperatingPotentialRadigraphyFixed?: any;
  CentralBeamAlignmentRadiographyFixed?: any;
  CongruenceOfRadiationRadioGraphyFixed?: any;
  EffectiveFocalSpotRadiographyFixed?: any;
  LinearityOfmAsLoadingRadiographyFixed?: any;
  ConsistencyOfRadiationOutputFixedRadiography?: any;
  RadiationLeakageLevelRadiographyFixed?: any;
  RadiationProtectionSurveyRadiographyFixed?: any;
}


/** Logos + SRF / ULR box — repeated at the top of each PDF page section. */


/** Company footer — repeated at the bottom of each PDF page section. */


interface ViewServiceReportProps extends EmbeddedViewReportPdfProps {}

const ViewServiceReportRadiographyFixed: React.FC<ViewServiceReportProps> = ({
  serviceIdProp,
  embedded = false,
  refreshKey = 0,
  onReportLoaded,
  autoSavePdfToken = 0,
  onPdfSaveComplete,
  saveReportPdf = saveReportPdfForRadiographyFixed,
  pdfFilenamePrefix = "RadiographyFixed",
}) => {
  const [searchParams] = useSearchParams();
  const serviceId = serviceIdProp || searchParams.get("serviceId");
  const reportContentId = getEmbeddedReportContentId(embedded);
  const pickRpId = (obj: any): string =>
    obj?.rpId || obj?.rpid || obj?.rpID || obj?.RPId || obj?.RPID || obj?.engineerAssigned?.rpId || obj?.engineerAssigned?.RPId || "N/A";
  const isToolUnexpired = (validTillRaw: string): boolean => {
    if (!validTillRaw) return false;
    const parsed = new Date(validTillRaw);
    if (Number.isNaN(parsed.getTime())) return false;
    const today = new Date();
    const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const validTillDate = new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
    return validTillDate >= todayStart;
  };
  const toolMatchesMachine = (tool: any, machineType: string): boolean => {
    const machines = tool?.applicableMachines;
    if (!Array.isArray(machines) || machines.length === 0) return false;
    const mt = String(machineType || "").trim().toLowerCase();
    return machines.some((m: any) => String(m).trim().toLowerCase() === mt);
  };

  const [loading, setLoading] = useState(true);
  const [report, setReport] = useState<ReportData | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [testData, setTestData] = useState<any>({});
  const [calculatedPages, setCalculatedPages] = useState<string>("");
  // Prefer DB-saved timer preference; fall back to localStorage
  const hasTimer = (() => {
    if (typeof report?.hasTimer === "boolean") return report.hasTimer;
    if (serviceId) return localStorage.getItem(`radiography-fixed-timer-${serviceId}`) === "true";
    return false;
  })();

  /** With timer: indices match legacy 4–10 (4=irradiation … 10=survey). Without timer: section 4 is omitted, so subtract 1 from 5–10. */
  const detailedSeq = (withTimerIndex: number) => (hasTimer ? withTimerIndex : withTimerIndex - 1);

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
          getReportHeaderForRadiographyFixed(serviceId),
          getDetails(serviceId),
          getTools(serviceId).catch(() => null),
        ]);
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
          return merged
            .filter((tool) => isToolUnexpired(tool.calibrationValidTill))
            .map((tool, idx) => ({ ...tool, slNumber: String(idx + 1) }));
        };
        const detailsData = detailsRes?.data?.data || detailsRes?.data || {};
        const srfForCache =
          response?.data?.srfNumber ||
          detailsData?.srfNumber ||
          detailsData?.srfNo ||
          "";
        let cachedOrderBySrf: any = null;
        if (srfForCache) {
          try {
            cachedOrderBySrf = JSON.parse(localStorage.getItem(`order-basic-by-srf-${srfForCache}`) || "null");
          } catch {
            cachedOrderBySrf = null;
          }
        }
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
        const detailsLeadOwner = detailsData?.leadOwner || detailsData?.leadowner || null;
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
        const engineerId =
          detailsData?.engineerAssigned?._id ||
          detailsData?.engineerAssigned?.id ||
          (typeof detailsData?.engineerAssigned === "string" ? detailsData.engineerAssigned : "");
        const machineType = String(detailsData?.machineType || "Radiography (Fixed)").trim();
        const machineToolsRes = engineerId
          ? await getAssignedToolsForEngineerByMachine(String(engineerId), machineType).catch(() => null)
          : null;

        if (response?.exists && response?.data) {
          setNotFound(false);
          const data = response.data;
          const headerTools = normalizeTools(
            data.toolsUsed || data.tools || data.standards || data.toolsAssigned
          );
          // getTools(serviceId) returns every tool assigned to the engineer — keep only
          // those whose applicableMachines includes this report's machine type.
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
          setReport({
            customerName: data.customerName || "N/A",
            address: data.address || "N/A",
            city: data.city || detailsData?.city || "",
            hospitalName: data.hospitalName || detailsData?.hospitalName || cachedOrderBySrf?.hospitalName || "",
            fullAddress: data.fullAddress || detailsData?.fullAddress || cachedOrderBySrf?.fullAddress || "",
            leadOwner: data.leadOwner || data.leadowner || detailsLeadOwner || cachedOrderBySrf?.leadOwner || "",
            manufacturerName: data.manufacturerName || detailsData?.manufacturerName || cachedOrderBySrf?.manufacturerName || "",
            leadOwnerType: data.leadOwnerType || data.leadownerType || detailsLeadOwnerRole || "",
            leadOwnerRole: data.leadOwnerRole || data.leadownerRole || detailsLeadOwnerRole || "",
            leadOwnerName: data.leadOwnerName || detailsLeadOwnerName || "",
            srfNumber: data.srfNumber || "N/A",
            srfDate: data.srfDate || data.testDate || qaTestDateStr,
            reportULRNumber:
              data.reportULRNumber ||
              data.reportUlrNumber ||
              data.reportULRNo ||
              data.ulrNumber ||
              detailsFirstQaTest?.reportULRNumber ||
              detailsFirstQaTest?.reportUlrNumber ||
              detailsFirstQaTest?.reportULRNo ||
              detailsFirstQaTest?.ulrNumber ||
              "N/A",
            testReportNumber: data.testReportNumber || "N/A",
            issueDate: data.issueDate || "",
            nomenclature: data.nomenclature || "Radiography (Fixed)",
            make: data.make || "N/A",
            model: data.model || "N/A",
            slNumber: data.slNumber || "N/A",
            condition: data.condition || "OK",
            testingProcedureNumber: data.testingProcedureNumber || "N/A",
            engineerNameRPId:
              detailsData?.engineerAssigned?.name ||
              data.engineerNameRPId ||
              "N/A",
            rpId: pickRpId(detailsData) || pickRpId(data),
            pages: data.pages || "N/A",
            testDate: data.testDate || "",
            testDueDate: data.testDueDate || "",
            duration: data.duration || "",
            location: data.location || "N/A",
            temperature: data.temperature || "",
            humidity: data.humidity || "",
            hasTimer: typeof data.hasTimer === "boolean" ? data.hasTimer : null,
            toolsUsed: mergedTools,
            // notes: data.notes || defaultNotes,
            qrCode: data.qrCode || "",
            engineerId: String(detailsData?.engineerAssigned?._id || detailsData?.engineerAssigned?.id || ""),
            reportStatus: String(detailsFirstQaTest?.reportStatus || data.reportStatus || "pending"),
            category: data.category || "N/A",
            authorizedSignatoryName:
              (typeof data.authorizedSignatory === "object" && data.authorizedSignatory?.name) ||
              data.authorizedSignatoryName ||
              "",
            authorizedSignatorySignature:
              (typeof data.authorizedSignatory === "object" && data.authorizedSignatory?.signature) ||
              data.authorizedSignatorySignature ||
              "",
          });

          setTestData({
            accuracyOfIrradiationTime: data.AccuracyOfIrradiationTimeRadiographyFixed || null,
            accuracyOfOperatingPotential: data.accuracyOfOperatingPotentialRadigraphyFixed || null,
            totalFilteration: data.TotalFilterationRadiographyFixed || null,
            centralBeamAlignment: data.CentralBeamAlignmentRadiographyFixed || null,
            congruence: data.CongruenceOfRadiationRadioGraphyFixed || null,
            effectiveFocalSpot: data.EffectiveFocalSpotRadiographyFixed || null,
            linearityOfMasLoading: data.LinearityOfmAsLoadingRadiographyFixed || null,
            outputConsistency: data.ConsistencyOfRadiationOutputFixedRadiography || null,
            radiationLeakageLevel: data.RadiationLeakageLevelRadiographyFixed || null,
            radiationProtectionSurvey: data.RadiationProtectionSurveyRadiographyFixed || null,
          });
          onReportLoaded?.();

        } else {
          setNotFound(true);
        }
      } catch (err) {
        console.error("Failed to load Radiography Fixed report:", err);
        setNotFound(true);
      } finally {
        setLoading(false);
        setIsRefreshing(false);
      }
    };

    fetchReport();
  }, [serviceId, refreshKey]);

  // Recompute page count from current in-memory test data so dynamic updates
  // immediately reflect in "No. of pages" before re-downloading PDF.
  useEffect(() => {
    if (loading || notFound) return;
    const summaryRows = generateRadiographySummaryRows(testData, hasTimer);
    const summaryPagesCount = Math.ceil(summaryRows.length / 18) || 1;
    // Rendered pages: 1 main + summary pages + 6 detailed pages + 1 declaration page.
    const pagesCount = 8 + summaryPagesCount;
    setCalculatedPages(String(pagesCount));
  }, [testData, hasTimer, loading, notFound]);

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

  const formatDate = (dateStr: string) => (!dateStr ? "-" : new Date(dateStr).toLocaleDateString("en-GB"));
  /** kVp tolerance sign from Total Filtration / AOP save payload ({ sign, value }). */
  const todayDate = new Date().toLocaleDateString("en-GB");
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

  // --- Helper Components ---

  const ReportPage: React.FC<{
    isLast?: boolean;
    children: React.ReactNode;
  }> = ({ isLast, children }) => (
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
      <ReportPdfPageHeader report={report!} formatDate={formatDate} />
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

  const TestSectionTitle = ({ num, title }: { num: number; title: string }) => (
    <h3 className="font-bold mb-2" style={{ fontSize: "12px" }}>
      {num}. {title}
    </h3>
  );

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
    if (loading) {
      return (
        <div className="min-h-screen flex items-center justify-center text-2xl font-semibold">
          Loading Radiography Fixed Report...
        </div>
      );
    }

    if (notFound || !report) {
      return (
        <div className="min-h-screen bg-gray-50 flex items-center justify-center">
          <div className="bg-white p-10 rounded-lg shadow-xl text-center">
            <h2 className="text-2xl font-bold text-red-600 mb-4">Report Not Found</h2>
            <p>Please generate and save the report header first.</p>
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

  const toolsArray = (report.toolsUsed || []).filter((tool) => isToolUnexpired(tool.calibrationValidTill));

  // Shared thin-border cell style
  /** Table body / value cells: centered, normal weight (headers use <th> + CSS). */
  const cellStyle = (extra?: React.CSSProperties): React.CSSProperties => {
    const padding = extra?.padding ? String(extra.padding) : '4px 6px';
    const parts = padding.trim().split(/\s+/);
    let finalPadding = padding;
    if (parts.length === 1) finalPadding = `${parts[0]} ${parts[0]} 4px ${parts[0]}`;
    else if (parts.length === 2) finalPadding = `${parts[0]} ${parts[1]} 4px ${parts[1]}`;
    else if (parts.length === 3) finalPadding = `${parts[0]} ${parts[1]} 4px ${parts[0]}`;
    else if (parts.length === 4) finalPadding = `${parts[0]} ${parts[1]} 4px ${parts[3]}`;

    return {
      fontSize: '11px',
      lineHeight: '1.3',
      minHeight: '0',
      height: 'auto',
      borderColor: '#000',
      textAlign: 'center',
      verticalAlign: 'middle',
      fontWeight: 400,
      boxSizing: 'border-box',
      ...extra,
      padding: finalPadding,
    };
  };

  const tableStyle: React.CSSProperties = {
    fontSize: '11px',
    tableLayout: 'fixed',
    borderCollapse: 'collapse',
    borderSpacing: '0',
    width: '100%',
    border: '0.1px solid #666',
    textAlign: 'center',
  };

  return (
    <>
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
            QA TEST REPORT FOR RADIOGRAPHY (FIXED) X-RAY EQUIPMENT
          </h1>
          <p className="text-center italic mb-4" style={{ fontSize: "9px" }}>
            (Periodic Quality Assurance shall be carried out at least once in two years as per AERB guidelines)
          </p>

          {/* Customer Details */}
          <section className="mb-3 text-[10px]">
            <SectionTitle title="1. Customer Details" />
            <div className="space-y-[2px]">
              {[
                ...(isManufacturerLeadOwner ? [["Name of the customer", manufacturerDisplayName]] : []),
                ["Name of the testing site", testingSiteName],
                ["Address of the testing site", testingSiteAddress],
              ].map(([label, value], index) => (
                <div key={label} className="flex">
                  <div className="w-6 text-right pr-1 font-semibold">1.{index + 1}</div>
                  <div className="w-64 font-semibold">{label}</div>
                  <div className="px-1 font-semibold">:</div>
                  <div className="flex-1 break-words">{value}</div>
                </div>
              ))}
            </div>
          </section>

          {/* Reference */}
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
                <div className="w-28">{formatDate(report.srfDate)}</div>
              </div>
              <div className="flex">
                <div className="w-6 text-right pr-1">2.2</div>
                <div className="w-64">Test Report No.</div>
                <div className="px-1">:</div>
                <div className="flex-1">{report.testReportNumber}</div>
                <div className="w-20">Issue Date</div>
                <div className="px-1">:</div>
                <div className="w-28">{formatDate(report.issueDate)}</div>
              </div>
            </div>
          </section>

          {/* Equipment Details */}
          <section className="mb-3 text-[10px]">
            <SectionTitle title="3. Details Of Device Under Test" />
            <div className="space-y-[2px]">
              {[
                ["Nomenclature / Type of equipment", report.nomenclature],
                ["Make", report.make || "-"],
                ["Model", report.model],
                ["Sl. No.", report.slNumber],
                ...(report.category && report.category !== "N/A" ? [["Category", report.category]] : []),
                ["Condition of Test Item", report.condition],
                ["Testing Procedure No.", report.testingProcedureNumber || "-"],
                ["Engineer's Name", report.engineerNameRPId || "-"],
                ["RP ID", report.rpId || "-"],
                ["No. of pages", calculatedPages || report.pages || "-"],
                ["QA Test Date", formatDate(report.testDate)],
                ["QA Test Due Date", formatDate(report.testDueDate)],
                ["Testing done at Location", report.location],
                ["Temperature (°C)", report.temperature || "-"],
                ["Humidity in RH (%)", report.humidity || "-"],
              ].map(([label, value], index) => (
                <div key={label} className="flex">
                  <div className="w-6 text-right pr-1">3.{index + 1}</div>
                  <div className="w-64">{label}</div>
                  <div className="px-1">:</div>
                  <div className="flex-1 break-words">{value}</div>
                </div>
              ))}
            </div>
          </section>

          {/* Tools Used */}
          <section className="mb-3">
            <h2 className="font-bold mb-4" style={{ fontSize: "12px" }}>
              4. Standards / Tools Used
            </h2>
            <table style={{ ...tableStyle, tableLayout: "fixed" }} className="compact-table">
              <thead>
                <tr>
                  {["Sl No.", "Nomenclature", "Make", "Model", "Sr. No.", "Certificate No.", "Valid Till"].map(
                    (h, i) => (
                      <th
                        key={h}
                        style={cellStyle({
                          fontWeight: 700,
                          border: "0.1px solid #666",
                          fontSize: "9px",
                          lineHeight: "1.2",
                          whiteSpace: "normal",
                          wordBreak: "break-word",
                          overflowWrap: "anywhere",
                          padding: "3px 4px",
                          width: ["6%", "18%", "12%", "12%", "10%", "10%", "16%", "16%"][i],
                        })}
                      >
                        {h}
                      </th>
                    )
                  )}
                </tr>
              </thead>
              <tbody>
                {toolsArray.length > 0 ? (
                  toolsArray.map((tool, i) => (
                    <tr key={i}>
                      <td style={cellStyle({ border: "0.1px solid #666" })}>{i + 1}</td>
                      <td style={cellStyle({ border: "0.1px solid #666" })}>{tool.nomenclature}</td>
                      <td style={cellStyle({ border: "0.1px solid #666" })}>{tool.make || "-"}</td>
                      <td style={cellStyle({ border: "0.1px solid #666" })}>{tool.model || "-"}</td>
                      <td style={cellStyle({ border: "0.1px solid #666" })}>{tool.SrNo}</td>
              
                      <td style={cellStyle({ border: "0.1px solid #666" })}>{tool.calibrationCertificateNo}</td>
                      <td style={cellStyle({ border: "0.1px solid #666" })}>{formatDate(tool.calibrationValidTill)}</td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={8} style={cellStyle({ border: "0.1px solid #666" })}>
                      No tools recorded
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </section>

          {/* Notes */}
          <div style={{ marginTop: "auto" }}>
            <ReportPdfPageNoteQR report={report!} />
          </div>
        </ReportPage>

        {/* PAGE 2+ SUMMARY TABLE (DYNAMIC) */}
        {(() => {
          const allRows = generateRadiographySummaryRows(testData, hasTimer);
          const chunkSize = 18;
          const chunks = [];
          for (let i = 0; i < allRows.length; i += chunkSize) {
            chunks.push(allRows.slice(i, i + chunkSize));
          }

          if (chunks.length === 0) {
            return (
              <ReportPage>
                <div style={{ width: "100%", flex: 1 }}>
                  <div className="text-center text-gray-500 py-10">No test results available.</div>
                </div>
              </ReportPage>
            );
          }

          return chunks.map((chunk, pageIdx) => {
            // Adjust the first row of chunks (except the absolute first) to handle parameter name repetition if split
            const displayRows = chunk.map((r, rowIdx) => {
              if (rowIdx === 0 && !r.isFirstRow) {
                // Find identifying info from previous rows in the original array
                const originalIdx = pageIdx * chunkSize;
                let srcIdx = originalIdx;
                while (srcIdx >= 0 && !allRows[srcIdx].isFirstRow) {
                  srcIdx--;
                }
                const sourceRow = allRows[srcIdx];

                // Count how many rows of this same parameter group are in this current chunk
                let groupCountInStore = 0;
                for (let k = 0; k < chunk.length; k++) {
                  if (k === 0 || (!chunk[k].isFirstRow)) {
                    groupCountInStore++;
                  } else {
                    break;
                  }
                }

                return {
                  ...r,
                  isFirstRow: true,
                  srNo: sourceRow.srNo,
                  parameter: `${sourceRow.parameter} (Cont.)`,
                  rowSpan: groupCountInStore,
                  ...(sourceRow.hasToleranceRowSpan
                    ? {
                        tolerance: sourceRow.tolerance,
                        toleranceRowSpan: groupCountInStore,
                        hasToleranceRowSpan: true,
                      }
                    : {}),
                  ...(sourceRow.hasMeasuredRowSpan
                    ? {
                        measured: sourceRow.measured,
                        measuredRowSpan: groupCountInStore,
                        hasMeasuredRowSpan: true,
                      }
                    : {}),
                };
              }
              return r;
            }).map((r, rowIdx, arr) => {
              if (!r.isFirstRow) return r;
              let span = 1;
              for (let k = rowIdx + 1; k < arr.length; k++) {
                if (arr[k].isFirstRow) break;
                span++;
              }
              return {
                ...r,
                rowSpan: span,
                ...(r.hasToleranceRowSpan ? { toleranceRowSpan: span } : {}),
                ...(r.hasMeasuredRowSpan ? { measuredRowSpan: span } : {}),
              };
            });

            return (
              <ReportPage key={`summary-page-${pageIdx}`}>
                <div style={{ width: "100%", flex: 1 }}>
                  <MainTestTableForRadiographyFixed
                    testData={testData}
                    hasTimer={hasTimer}
                    rows={displayRows}
                    isContinuation={pageIdx > 0}
                  />
                </div>
              </ReportPage>
            );
          });
        })()}

        {/* PAGE 4 - DETAILED TEST RESULTS (PART 1) - Tests 1, 2, 3 */}
        <ReportPage>
          <div className="report-pdf-last-main" style={{ width: "100%", flex: 1 }}>
            <h2 className="font-bold text-center underline mb-4" style={{ fontSize: "16px" }}>
              DETAILED TEST RESULTS
            </h2>

            {/* 1. Congruence */}
            {testData.congruence && (
              <div className="mb-4 test-section">
                <TestSectionTitle num={1} title="Congruence of Radiation & Optical Field" />
                {testData.congruence.techniqueFactors &&
                  Array.isArray(testData.congruence.techniqueFactors) &&
                  testData.congruence.techniqueFactors.length > 0 && (
                    <div style={{ marginBottom: "20px" }}>
                      <p style={{ fontSize: "9px", fontWeight: "bold", marginBottom: "10px" }}>Technique Factors:</p>
                      <table style={{ ...tableStyle, width: "100%" }}>
                        <thead>
                          <tr>
                            {["FFD (cm)", "kV", "mAs"].map((h) => (
                              <th
                                key={h}
                                style={cellStyle({ fontWeight: 700, border: "0.1px solid #666", padding: "1px 8px" })}
                              >
                                {h}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {testData.congruence.techniqueFactors.map((tf: any, idx: number) => (
                            <tr key={idx}>
                              <td style={cellStyle({ border: "0.1px solid #666", padding: "1px 8px" })}>{tf.fcd || "-"}</td>
                              <td style={cellStyle({ border: "0.1px solid #666", padding: "1px 8px" })}>{tf.kv || "-"}</td>
                              <td style={cellStyle({ border: "0.1px solid #666", padding: "1px 8px" })}>{tf.mas || "-"}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                {testData.congruence.congruenceMeasurements?.length > 0 && (
                  <table style={tableStyle} className="compact-table">
                    <thead>
                      <tr>
                        {["Dimension", "Observed Shift (cm)", "Edge Shift (cm)", "% FFD", "Tolerance (%)", "Remarks"].map(
                          (h) => (
                            <th key={h} style={cellStyle({ fontWeight: 700, border: "0.1px solid #666" })}>
                              {h}
                            </th>
                          )
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {testData.congruence.congruenceMeasurements.map((row: any, i: number) => (
                        <tr key={i}>
                          <td style={cellStyle({ border: "0.1px solid #666" })}>{row.dimension || "-"}</td>
                          <td style={cellStyle({ border: "0.1px solid #666" })}>{displayNumeric(row.observedShift)}</td>
                          <td style={cellStyle({ border: "0.1px solid #666" })}>{displayNumeric(row.edgeShift)}</td>
                          <td style={cellStyle({ border: "0.1px solid #666" })}>{displayNumeric(row.percentFED)}</td>
                          <td style={cellStyle({ border: "0.1px solid #666" })}>{displayNumeric(row.tolerance)}</td>
                          <td style={cellStyle({ border: "0.1px solid #666" })}>{row.remark || "-"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}

            {/* 2. Central Beam Alignment */}
            {testData.centralBeamAlignment && (
              <div className="mb-4 test-section">
                <TestSectionTitle num={2} title="Central Beam Alignment" />
                {testData.centralBeamAlignment.techniqueFactors && (
                  <div style={{ marginBottom: "20px" }}>
                    <p style={{ fontSize: "10px", fontWeight: "bold", marginBottom: "10px" }}>Operating parameters:</p>
                    <table style={{ ...tableStyle, width: "100%" }}>
                      <thead>
                        <tr>
                          {["FFD (cm)", "kV", "mAs"].map((h) => (
                            <th
                              key={h}
                              style={cellStyle({ fontWeight: 700, border: "0.1px solid #666", padding: "1px 8px" })}
                            >
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td style={cellStyle({ border: "0.1px solid #666", padding: "1px 8px" })}>
                            {testData.centralBeamAlignment.techniqueFactors.fcd || "-"}
                          </td>
                          <td style={cellStyle({ border: "0.1px solid #666", padding: "1px 8px" })}>
                            {testData.centralBeamAlignment.techniqueFactors.kv || "-"}
                          </td>
                          <td style={cellStyle({ border: "0.1px solid #666", padding: "1px 8px" })}>
                            {testData.centralBeamAlignment.techniqueFactors.mas || "-"}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                )}
                {testData.centralBeamAlignment.observedTilt && (
                  <div>
                    <p style={{ fontSize: "11px", marginBottom: "4px" }}>
                      Observe the images of the two steel balls on the radiograph and evaluate tilt in the central beam
                    </p>
                    <table style={tableStyle} className="compact-table">
                      <tbody>
                        <tr>
                          <th scope="row" style={cellStyle({ width: "50%", border: "0.1px solid #666", fontWeight: 700 })}>
                            Observed tilt
                          </th>
                          <td style={cellStyle({ border: "0.1px solid #666" })}>
                            {formatCentralBeamObservedTilt(testData.centralBeamAlignment.observedTilt.value)}
                            {testData.centralBeamAlignment.observedTilt.remark && (
                              <span style={{ marginLeft: "8px" }}>{testData.centralBeamAlignment.observedTilt.remark}</span>
                            )}
                          </td>
                        </tr>
                        <tr>
                          <th scope="row" style={cellStyle({ border: "0.1px solid #666", fontWeight: 700 })}>
                            Tolerance: Central Beam Alignment
                          </th>
                          <td style={cellStyle({ border: "0.1px solid #666" })}>
                            {testData.centralBeamAlignment.tolerance && typeof testData.centralBeamAlignment.tolerance === "object"
                              ? `${testData.centralBeamAlignment.tolerance.operator || "<"} ${testData.centralBeamAlignment.tolerance.value || "1.5"}°`
                              : testData.centralBeamAlignment.tolerance || "< 1.5°"}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* 3. Effective Focal Spot */}
            {testData.effectiveFocalSpot && (
              <div className="mb-4 test-section">
                <TestSectionTitle num={3} title="Effective Focal Spot Size" />
                <div style={{ marginBottom: "4px" }}>
                  <table style={{ ...tableStyle, width: "100%" }}>
                    <thead>
                      <tr>
                        <th style={cellStyle({ fontWeight: 700, border: "0.1px solid #666", padding: "1px 12px" })}>
                          FFD (cm)
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td style={cellStyle({ border: "0.1px solid #666", padding: "1px 12px" })}>
                          {testData.effectiveFocalSpot.fcd || "-"}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                {testData.effectiveFocalSpot.focalSpots?.length > 0 && (
                  <table style={tableStyle} className="compact-table">
                    <thead>
                      <tr>
                        <th style={cellStyle({ fontWeight: 700, border: "0.1px solid #666", width: "14%" })}></th>
                        <th style={cellStyle({ fontWeight: 700, border: "0.1px solid #666", width: "26%" })}>
                          Stated Focal Spot of Tube (mm)
                        </th>
                        <th style={cellStyle({ fontWeight: 700, border: "0.1px solid #666", width: "26%" })}>
                          Measured Focal Spot (mm)
                        </th>
                        <th
                          style={{
                            ...cellStyle({ fontWeight: 700, border: "0.1px solid #666", width: "34%" }),
                            textAlign: "center",
                            fontSize: "10px",
                            lineHeight: "1.3",
                            padding: "2px 4px",
                          }}
                        >
                          Tolerance:
                          <br />
                          1. +{testData.effectiveFocalSpot?.toleranceCriteria?.small?.multiplier ?? 0.5} f For f &lt;{" "}
                          {testData.effectiveFocalSpot?.toleranceCriteria?.small?.upperLimit ?? 0.8} mm
                          <br />
                          2. +{testData.effectiveFocalSpot?.toleranceCriteria?.medium?.multiplier ?? 0.4} f For{" "}
                          {testData.effectiveFocalSpot?.toleranceCriteria?.medium?.lowerLimit ?? 0.8} &lt;= f &lt;={" "}
                          {testData.effectiveFocalSpot?.toleranceCriteria?.medium?.upperLimit ?? 1.5} mm
                          <br />
                          3. +{testData.effectiveFocalSpot?.toleranceCriteria?.large?.multiplier ?? 0.3} f For f &gt;{" "}
                          {testData.effectiveFocalSpot?.toleranceCriteria?.large?.lowerLimit ?? 1.5} mm
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {testData.effectiveFocalSpot.focalSpots.slice(0, 2).map((spot: any, i: number) => {
                        const fmt = (val: any) => {
                          if (val === undefined || val === null || val === "") return "-";
                          const n = typeof val === "number" ? val : parseFloat(val);
                          return isNaN(n) ? "-" : n.toFixed(1);
                        };
                        const stated = fmt(
                          spot.statedNominal ??
                          (spot.statedWidth != null && spot.statedHeight != null
                            ? (Number(spot.statedWidth) + Number(spot.statedHeight)) / 2
                            : spot.statedWidth ?? spot.statedHeight)
                        );
                        const measured = fmt(
                          spot.measuredNominal ??
                          (spot.measuredWidth != null && spot.measuredHeight != null
                            ? (Number(spot.measuredWidth) + Number(spot.measuredHeight)) / 2
                            : spot.measuredWidth ?? spot.measuredHeight)
                        );
                        return (
                          <tr key={i}>
                            <th
                              scope="row"
                              style={cellStyle({ border: "0.1px solid #666", padding: "2px 4px", fontWeight: 700 })}
                            >
                              {spot.focusType || (i === 0 ? "Large Focus" : "Small Focus")}
                            </th>
                            <td style={cellStyle({ border: "0.1px solid #666" })}>{stated}</td>
                            <td style={cellStyle({ border: "0.1px solid #666" })}>{measured}</td>
                            <td style={cellStyle({ border: "0.1px solid #666" })}>{spot.remark || "-"}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            )}

          </div>
        </ReportPage>

        {/* PAGE 5 - DETAILED TEST RESULTS (PART 2) - Test 4 (Request per user) */}
        <ReportPage>
          <div className="report-pdf-last-main" style={{ width: "100%", flex: 1 }}>
            {/* 4. Accuracy of Irradiation Time (timer units only) */}
            {hasTimer && testData.accuracyOfIrradiationTime && (
              <div className="mb-4 test-section">
                <TestSectionTitle num={4} title="Accuracy of Irradiation Time" />
                {testData.accuracyOfIrradiationTime.testConditions && (
                  <div style={{ marginBottom: "20px" }}>
                    <p style={{ fontSize: "9px", fontWeight: "bold", marginBottom: "10px" }}>Test Conditions:</p>
                    <table style={{ ...tableStyle, width: "100%" }}>
                      <thead>
                        <tr>
                          {["FDD (cm)", "kV", "mA"].map((h) => (
                            <th
                              key={h}
                              style={cellStyle({ fontWeight: 700, border: "0.1px solid #666", padding: "1px 8px" })}
                            >
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td style={cellStyle({ border: "0.1px solid #666", padding: "1px 8px" })}>
                            {testData.accuracyOfIrradiationTime.testConditions.fcd || "-"}
                          </td>
                          <td style={cellStyle({ border: "0.1px solid #666", padding: "1px 8px" })}>
                            {testData.accuracyOfIrradiationTime.testConditions.kv || "-"}
                          </td>
                          <td style={cellStyle({ border: "0.1px solid #666", padding: "1px 8px" })}>
                            {testData.accuracyOfIrradiationTime.testConditions.ma || "-"}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                )}
                {testData.accuracyOfIrradiationTime.irradiationTimes?.length > 0 &&
                  (() => {
                    const tol = testData.accuracyOfIrradiationTime.tolerance;
                    const tolOp = tol?.operator || "<=";
                    const tolVal = parseFloat(tol?.value ?? "10");
                    const calcError = (set: string, meas: string) => {
                      const s = parseFloat(set),
                        m = parseFloat(meas);
                      if (isNaN(s) || isNaN(m) || s === 0) return "-";
                      return Math.abs(((m - s) / s) * 100).toFixed(2);
                    };
                    const getRemark = (errorPct: string) => {
                      if (errorPct === "-" || isNaN(tolVal)) return "-";
                      const err = parseFloat(errorPct);
                      if (isNaN(err)) return "-";
                      switch (tolOp) {
                        case ">":
                          return err > tolVal ? "PASS" : "FAIL";
                        case "<":
                          return err < tolVal ? "PASS" : "FAIL";
                        case ">=":
                          return err >= tolVal ? "PASS" : "FAIL";
                        case "<=":
                          return err <= tolVal ? "PASS" : "FAIL";
                        default:
                          return "-";
                      }
                    };
                    return (
                      <div style={{ marginBottom: "4px" }}>
                        <table style={tableStyle} className="compact-table">
                          <thead>
                            <tr>
                              {["Set Time (sec)", "Measured Time (sec)", "% Error", "Remarks"].map((h) => (
                                <th key={h} style={cellStyle({ fontWeight: 700, border: "0.1px solid #666" })}>
                                  {h}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {testData.accuracyOfIrradiationTime.irradiationTimes.map((row: any, i: number) => {
                              const error = calcError(String(row.setTime ?? ""), String(row.measuredTime ?? ""));
                              const remark = getRemark(error);
                              return (
                                <tr key={i}>
                                  <td style={cellStyle({ border: "0.1px solid #666" })}>{row.setTime || "-"}</td>
                                  <td style={cellStyle({ border: "0.1px solid #666" })}>{row.measuredTime || "-"}</td>
                                  <td style={cellStyle({ border: "0.1px solid #666" })}>
                                    {error !== "-" ? `${error}%` : "-"}
                                  </td>
                                  <td style={cellStyle({ border: "0.1px solid #666" })}>{remark}</td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                        {tol && (
                          <p style={{ fontSize: "11px", marginTop: "2px" }}>
                            <strong>Tolerance:</strong> Error {tol.operator || "<="} {tol.value || "-"}%
                          </p>
                        )}
                      </div>
                    );
                  })()}
              </div>
            )}
            {(testData.accuracyOfOperatingPotential || testData.totalFilteration?.measurements?.length > 0) && (
              <div className="mb-4 test-section">
                <TestSectionTitle num={detailedSeq(5)} title="Accuracy of Operating Potential" />
                {(() => {
                  const primaryRows = Array.isArray(testData.accuracyOfOperatingPotential?.table2)
                    ? testData.accuracyOfOperatingPotential.table2
                    : [];
                  const fallbackRows = Array.isArray(testData.totalFilteration?.measurements)
                    ? testData.totalFilteration.measurements.map((row: any) => ({
                      setKV: row.appliedKvp || row.setKV || "",
                      measuredValues: Array.isArray(row.measuredValues) ? row.measuredValues : [],
                      avgKvp: row.averageKvp || "",
                      remarks: row.remarks || "",
                    }))
                    : [];
                  const rows = primaryRows.length > 0 ? primaryRows : fallbackRows;
                  const stationLabels =
                    (primaryRows.length > 0
                      ? testData.accuracyOfOperatingPotential?.mAStations || testData.totalFilteration?.mAStations
                      : testData.totalFilteration?.mAStations || testData.accuracyOfOperatingPotential?.mAStations) ||
                    ["10 mA", "100 mA"];
                  const { sign: kvToleranceSign, value: kvToleranceVal } =
                    resolveOperatingPotentialTolerance(testData);
                  if (rows.length === 0) return null;
                  return (
                    <div style={{ marginBottom: "5px" }}>
                      <p style={{ fontSize: "10px", fontWeight: "bold", marginBottom: "5px" }}>
                        Accuracy of kVp at Different mA Stations:
                      </p>
                      <table style={tableStyle} className="compact-table">
                        <thead>
                          <tr>
                            {["Set kV", ...stationLabels, "Avg kVp", "Remarks"].map((h) => (
                              <th key={h} style={cellStyle({ fontWeight: 700, border: "0.1px solid #666" })}>
                                {h}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {rows.map((row: any, i: number) => {
                            const cells = Array.isArray(row.measuredValues)
                              ? row.measuredValues
                              : [row.ma10, row.ma100, row.ma200];
                            const nums = cells.map((v: any) => parseFloat(v)).filter((n: number) => !isNaN(n));
                            const computedAvg = nums.length ? (nums.reduce((a: number, b: number) => a + b, 0) / nums.length).toFixed(2) : "";
                            return (
                              <tr key={i}>
                                <td style={cellStyle({ border: "0.1px solid #666" })}>{row.setKV || row.appliedKvp || "-"}</td>
                                {stationLabels.map((_: string, j: number) => (
                                  <td key={j} style={cellStyle({ border: "0.1px solid #666" })}>
                                    {cells[j] != null && cells[j] !== "" ? cells[j] : "-"}
                                  </td>
                                ))}
                                <td style={cellStyle({ border: "0.1px solid #666" })}>{row.avgKvp || row.averageKvp || computedAvg || "-"}</td>
                                <td style={cellStyle({ border: "0.1px solid #666" })}>{row.remarks || "-"}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                      {kvToleranceVal !== "" && (
                        <p style={{ fontSize: "11px", marginTop: "4px" }}>
                          <strong>Tolerance:</strong> {kvToleranceSign} {kvToleranceVal} kVp
                        </p>
                      )}
                    </div>
                  );
                })()}
              </div>
            )}
          </div>
        </ReportPage>

        {/* PAGE 6 - DETAILED TEST RESULTS (PART 3) - Tests 6, 7 */}
        <ReportPage>
          <div className="report-pdf-last-main" style={{ width: "100%", flex: 1 }}>
            {/* 6. Total Filtration */}
            {testData.totalFilteration && (
              <div className="mb-4 test-section">
                <TestSectionTitle num={detailedSeq(6)} title="Total Filtration" />
                {testData.totalFilteration.totalFiltration &&
                  (() => {
                    const tf = testData.totalFilteration.totalFiltration;
                    const ft = testData.totalFilteration.filtrationTolerance || {};
                    const measuredStr = String(tf.required ?? tf.measured ?? "");
                    const { remark: filtRemark, requiredMmAl: reqTol } = evaluateTotalFiltrationPassFail(
                      tf.atKvp,
                      measuredStr,
                      ft
                    );
                    return (
                      <div style={{ marginTop: "6px" }}>
                        <table style={tableStyle} className="compact-table">
                          <tbody>
                            {[
                              ["At kVp", `${tf.atKvp || "-"} kVp`],
                              ["Measured Total Filtration", `${measuredStr || "-"} mm Al`],
                              ["Required (Tolerance)", !isNaN(reqTol) ? `≥ ${reqTol} mm Al` : "-"],
                              ["Result", filtRemark],
                            ].map(([label, val]) => (
                              <tr key={label}>
                                <th
                                  scope="row"
                                  style={cellStyle({
                                    width: "50%",
                                    border: "0.1px solid #666",
                                    padding: "2px 6px",
                                    fontWeight: 700,
                                  })}
                                >
                                  {label}
                                </th>
                                <td style={cellStyle({ border: "0.1px solid #666" })}>{val}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                        <p style={{ fontSize: "10px", marginTop: "3px", color: "#444" }}>
                          <strong>Tolerance criteria: </strong>
                          {ft.forKvGreaterThan70 ?? "1.5"} mm Al for kV ≤ {ft.kvThreshold1 ?? "70"} |{" "}
                          {ft.forKvBetween70And100 ?? "2.0"} mm Al for {ft.kvThreshold1 ?? "70"} &lt; kV ≤{" "}
                          {ft.kvThreshold2 ?? "100"} | {ft.forKvGreaterThan100 ?? "2.5"} mm Al for kV &gt;{" "}
                          {ft.kvThreshold2 ?? "100"}
                        </p>
                      </div>
                    );
                  })()}
              </div>
            )}

            {/* 7. Linearity of mA / mAs Loading */}
            {testData.linearityOfMasLoading && (() => {
              const t1 = Array.isArray(testData.linearityOfMasLoading.table1)
                ? testData.linearityOfMasLoading.table1[0]
                : testData.linearityOfMasLoading.table1;
              const timeStr = t1?.time !== undefined && t1?.time !== null ? String(t1.time).trim() : "";
              const timeVal = parseFloat(timeStr);
              const isMaLoading = timeStr !== "" && !isNaN(timeVal) && timeVal > 0;
              const linearityTitle = isMaLoading ? "Linearity of mA Loading" : "Linearity of mAs Loading";
              const stationColumnLabel = isMaLoading ? "mA" : "mAs Range";
              const xUnitLabel = isMaLoading ? "X (mGy/(mA*s))" : "X (mGy/mAs)";

              return (
                <div className="mb-4 test-section">
                  <TestSectionTitle
                    num={detailedSeq(7)}
                    title={linearityTitle}
                  />
                  {t1 && (
                    <div style={{ marginBottom: "20px" }}>
                      <p style={{ fontSize: "11px", fontWeight: "bold", marginBottom: "10px" }}>Test Conditions:</p>
                      <table style={{ ...tableStyle, width: "100%" }}>
                        <thead>
                          <tr>
                            <th style={cellStyle({ fontWeight: 700, border: "0.1px solid #666", padding: "1px 12px" })}>
                              FDD (cm)
                            </th>
                            <th style={cellStyle({ fontWeight: 700, border: "0.1px solid #666", padding: "1px 12px" })}>
                              kV
                            </th>
                            {isMaLoading && (
                              <th
                                style={cellStyle({ fontWeight: 700, border: "0.1px solid #666", padding: "1px 12px" })}
                              >
                                Time (sec)
                              </th>
                            )}
                          </tr>
                        </thead>
                        <tbody>
                          <tr>
                            <td style={cellStyle({ border: "0.1px solid #666", padding: "1px 12px" })}>
                              {t1?.fcd || "-"}
                            </td>
                            <td style={cellStyle({ border: "0.1px solid #666", padding: "1px 12px" })}>
                              {t1?.kv || "-"}
                            </td>
                            {isMaLoading && (
                              <td style={cellStyle({ border: "0.1px solid #666", padding: "1px 12px" })}>
                                {t1?.time || "-"}
                              </td>
                            )}
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  )}
                  {testData.linearityOfMasLoading.table2?.length > 0 &&
                    (() => {
                      const rows = testData.linearityOfMasLoading.table2;
                      const tolVal = parseFloat(testData.linearityOfMasLoading.tolerance ?? "0.1") || 0.1;
                      const tolOp = testData.linearityOfMasLoading.toleranceOperator ?? "<=";
                      const fmtV = (val: any) => {
                        if (val === undefined || val === null) return "-";
                        const s = String(val).trim();
                        return s === "" || s === "—" || s === "undefined" || s === "null" ? "-" : s;
                      };
                      const xValues: number[] = [];
                      const processedRows = rows.map((row: any) => {
                        const outputs = (row.measuredOutputs ?? [])
                          .map((v: any) => parseFloat(v))
                          .filter((v: number) => !isNaN(v) && v > 0);
                        const avg =
                          outputs.length > 0 ? outputs.reduce((a: number, b: number) => a + b, 0) / outputs.length : null;
                        const avgDisplay = avg !== null ? parseFloat(avg.toFixed(4)).toFixed(4) : "—";
                        const mAsLabel = String(row.mAsApplied ?? row.mAsRange ?? row.ma ?? row.mA ?? "");
                        const match = mAsLabel.match(/(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)/);
                        const stationVal = match ? (parseFloat(match[1]) + parseFloat(match[2])) / 2 : parseFloat(mAsLabel) || 0;
                        const denom = isMaLoading ? stationVal * timeVal : stationVal;
                        const x = avg !== null && denom > 0 ? avg / denom : null;
                        const xDisplay = x !== null ? parseFloat(x.toFixed(4)).toFixed(4) : "—";
                        if (x !== null) xValues.push(parseFloat(x.toFixed(4)));
                        return { ...row, _avgDisplay: avgDisplay, _xDisplay: xDisplay };
                      });
                      const hasData = xValues.length > 0;
                      const xMax = hasData ? parseFloat(Math.max(...xValues).toFixed(4)).toFixed(4) : "—";
                      const xMin = hasData ? parseFloat(Math.min(...xValues).toFixed(4)).toFixed(4) : "—";
                      const colNum =
                        hasData && xMax !== "—" && xMin !== "—" && parseFloat(xMax) + parseFloat(xMin) > 0
                          ? Math.abs(parseFloat(xMax) - parseFloat(xMin)) / (parseFloat(xMax) + parseFloat(xMin))
                          : 0;
                      const col = hasData && colNum > 0 ? parseFloat(colNum.toFixed(4)).toFixed(4) : "—";
                      let pass = false;
                      if (hasData && col !== "—") {
                        const cv = parseFloat(col);
                        switch (tolOp) {
                          case "<":
                            pass = cv < tolVal;
                            break;
                          case ">":
                            pass = cv > tolVal;
                            break;
                          case "<=":
                            pass = cv <= tolVal;
                            break;
                          case ">=":
                            pass = cv >= tolVal;
                            break;
                          default:
                            pass = cv <= tolVal;
                        }
                      }
                      const remarks = hasData && col !== "—" ? (pass ? "Pass" : "Fail") : "—";
                      const measHeadersRaw = testData.linearityOfMasLoading.measHeaders || [];
                      const maxOutLen = Math.max(
                        0,
                        ...processedRows.map((r: any) => (r.measuredOutputs || []).length),
                        Array.isArray(measHeadersRaw) ? measHeadersRaw.length : 0,
                      );
                      const measHeaders =
                        Array.isArray(measHeadersRaw) && measHeadersRaw.length > 0
                          ? [
                            ...measHeadersRaw.map((h: string, i: number) => h || `Meas ${i + 1}`),
                            ...Array.from(
                              { length: Math.max(0, maxOutLen - measHeadersRaw.length) },
                              (_, i) => `Meas ${measHeadersRaw.length + i + 1}`,
                            ),
                          ]
                          : Array.from({ length: Math.max(maxOutLen, 3) }, (_, i) => `Meas ${i + 1}`);
                      return (
                        <div style={{ marginBottom: "4px" }}>
                          <table style={{ ...tableStyle, fontSize: "10px" }}>
                            <thead>
                              <tr>
                                <th
                                  rowSpan={2}
                                  style={cellStyle({ fontWeight: 700, border: "0.1px solid #666", fontSize: "10px", verticalAlign: "middle" })}
                                >
                                  {stationColumnLabel}
                                </th>
                                <th
                                  colSpan={measHeaders.length}
                                  style={cellStyle({ fontWeight: 700, border: "0.1px solid #666", fontSize: "10px" })}
                                >
                                  Output (mGy)
                                </th>
                                <th
                                  rowSpan={2}
                                  style={cellStyle({ fontWeight: 700, border: "0.1px solid #666", fontSize: "10px", verticalAlign: "middle" })}
                                >
                                  Avg Output
                                </th>
                                <th
                                  rowSpan={2}
                                  style={cellStyle({ fontWeight: 700, border: "0.1px solid #666", fontSize: "10px", verticalAlign: "middle" })}
                                >
                                  {xUnitLabel}
                                </th>
                                <th
                                  rowSpan={2}
                                  style={cellStyle({ fontWeight: 700, border: "0.1px solid #666", fontSize: "10px", verticalAlign: "middle" })}
                                >
                                  X MAX
                                </th>
                                <th
                                  rowSpan={2}
                                  style={cellStyle({ fontWeight: 700, border: "0.1px solid #666", fontSize: "10px", verticalAlign: "middle" })}
                                >
                                  X MIN
                                </th>
                                <th
                                  rowSpan={2}
                                  style={cellStyle({ fontWeight: 700, border: "0.1px solid #666", fontSize: "10px", verticalAlign: "middle" })}
                                >
                                  CoL
                                </th>
                                <th
                                  rowSpan={2}
                                  style={cellStyle({ fontWeight: 700, border: "0.1px solid #666", fontSize: "10px", verticalAlign: "middle" })}
                                >
                                  Remarks
                                </th>
                              </tr>
                              <tr>
                                {measHeaders.map((h: string, idx: number) => (
                                  <th
                                    key={idx}
                                    style={cellStyle({ fontWeight: 700, border: "0.1px solid #666", fontSize: "10px" })}
                                  >
                                    {h || `Meas ${idx + 1}`}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {processedRows.map((row: any, i: number) => (
                                <tr key={i}>
                                  <td style={cellStyle({ border: "0.1px solid #666", fontSize: "10px" })}>
                                    {fmtV(row.mAsApplied ?? row.mAsRange)}
                                  </td>
                                  {measHeaders.map((_: string, idx: number) => (
                                    <td key={idx} style={cellStyle({ border: "0.1px solid #666", fontSize: "10px" })}>
                                      {fmtV(row.measuredOutputs?.[idx])}
                                    </td>
                                  ))}
                                  <td style={cellStyle({ border: "0.1px solid #666", fontSize: "10px" })}>
                                    {row._avgDisplay}
                                  </td>
                                  <td style={cellStyle({ border: "0.1px solid #666", fontSize: "10px" })}>
                                    {row._xDisplay}
                                  </td>
                                  {i === 0 ? (
                                    <>
                                      <td
                                        rowSpan={rows.length}
                                        style={cellStyle({
                                          border: "0.1px solid #666",
                                          fontSize: "10px",
                                          verticalAlign: "middle",
                                        })}
                                      >
                                        {xMax}
                                      </td>
                                      <td
                                        rowSpan={rows.length}
                                        style={cellStyle({
                                          border: "0.1px solid #666",
                                          fontSize: "10px",
                                          verticalAlign: "middle",
                                        })}
                                      >
                                        {xMin}
                                      </td>
                                      <td
                                        rowSpan={rows.length}
                                        style={cellStyle({
                                          border: "0.1px solid #666",
                                          fontSize: "10px",
                                          verticalAlign: "middle",
                                        })}
                                      >
                                        {col}
                                      </td>
                                      <td
                                        rowSpan={rows.length}
                                        style={cellStyle({
                                          border: "0.1px solid #666",
                                          fontSize: "10px",
                                          verticalAlign: "middle",
                                        })}
                                      >
                                        {remarks}
                                      </td>
                                    </>
                                  ) : null}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                          <p style={{ fontSize: "10px", marginTop: "2px" }}>
                            <strong>Tolerance (CoL):</strong> {testData.linearityOfMasLoading.toleranceOperator || "≤"}{" "}
                            {testData.linearityOfMasLoading.tolerance || "0.1"}
                          </p>
                        </div>
                      );
                    })()}
                </div>
              );
            })()}

          </div>
        </ReportPage>

        {/* PAGE 7 - DETAILED TEST RESULTS (PART 4) - Tests 8, 9 */}
        <ReportPage>
          <div className="report-pdf-last-main" style={{ width: "100%", flex: 1 }}>
            {/* 8. Consistency of Radiation Output (Moved from Page 5) */}
            {testData.outputConsistency && (
              <div className="mb-4 test-section">
                <TestSectionTitle num={detailedSeq(8)} title="Consistency of Radiation Output" />
                {testData.outputConsistency.ffd?.value && (
                  <div style={{ marginBottom: "20px" }}>
                    <p style={{ fontSize: "10px", fontWeight: "bold", marginBottom: "10px" }}>Operating Parameters</p>
                    <table style={{ ...tableStyle, width: "100%" }}>
                      <thead>
                        <tr>
                          <th style={cellStyle({ fontWeight: 700, border: "0.1px solid #666", padding: "1px 12px" })}>
                            FDD (cm)
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td style={cellStyle({ border: "0.1px solid #666", padding: "1px 12px" })}>
                            {testData.outputConsistency.ffd.value}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                )}
                {testData.outputConsistency.outputRows?.length > 0 &&
                  (() => {
                    const rows = testData.outputConsistency.outputRows;
                    const measCount = Math.max(...rows.map((r: any) => (r.outputs ?? []).length), 1);
                    const savedMeasHeaders = Array.isArray(testData.outputConsistency.measurementHeaders)
                      && testData.outputConsistency.measurementHeaders.length > 0
                      ? testData.outputConsistency.measurementHeaders
                      : Array.from({ length: measCount }, (_, i) => `Meas ${i + 1}`);
                    const tolVal = parseFloat(testData.outputConsistency.tolerance?.value ?? "0.05") || 0.05;
                    const tolOp = testData.outputConsistency.tolerance?.operator ?? "<";
                    const getVal = (o: any): number => {
                      if (o == null) return NaN;
                      if (typeof o === "number") return o;
                      if (typeof o === "string") return parseFloat(o);
                      if (typeof o === "object" && "value" in o) return parseFloat(o.value);
                      return NaN;
                    };
                    return (
                      <div style={{ marginBottom: "4px" }}>
                        <p style={{ fontSize: "10px", fontWeight: "bold", marginBottom: "10px" }}>Output Measurement</p>
                        <table style={{ ...tableStyle, fontSize: "10px", tableLayout: "auto" }}>
                          <thead>
                            <tr>
                              <th style={cellStyle({ fontWeight: 700, border: "0.1px solid #666", fontSize: "10px" })}>
                                kV
                              </th>
                              <th style={cellStyle({ fontWeight: 700, border: "0.1px solid #666", fontSize: "10px" })}>
                                mAs
                              </th>
                              {savedMeasHeaders.map((header: string, i: number) => (
                                <th
                                  key={i}
                                  style={cellStyle({ fontWeight: 700, border: "0.1px solid #666", fontSize: "10px" })}
                                >
                                  {header}
                                </th>
                              ))}
                              <th style={cellStyle({ fontWeight: 700, border: "0.1px solid #666", fontSize: "10px" })}>
                                Avg (X̄)
                              </th>
                              <th style={cellStyle({ fontWeight: 700, border: "0.1px solid #666", fontSize: "10px" })}>
                                CoV
                              </th>
                              <th style={cellStyle({ fontWeight: 700, border: "0.1px solid #666", fontSize: "10px" })}>
                                Remark
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {rows.map((row: any, i: number) => {
                              const outputs: number[] = (row.outputs ?? [])
                                .map(getVal)
                                .filter((n: number) => !isNaN(n) && n > 0);
                              const avg =
                                outputs.length > 0 ? outputs.reduce((a: number, b: number) => a + b, 0) / outputs.length : null;
                              const avgDisplay = avg !== null ? avg.toFixed(4) : row.avg || "-";
                              let covDisplay = "-",
                                remark = row.remark || "-";
                              if (avg !== null && avg > 0) {
                                const variance =
                                  outputs.reduce((s: number, v: number) => s + Math.pow(v - avg, 2), 0) / outputs.length;
                                const cov = Math.sqrt(variance) / avg;
                                if (isFinite(cov)) {
                                  covDisplay = cov.toFixed(3);
                                  if (tolOp === "<") remark = cov < tolVal ? "Pass" : "Fail";
                                  else if (tolOp === "<=") remark = cov <= tolVal ? "Pass" : "Fail";
                                  else if (tolOp === ">") remark = cov > tolVal ? "Pass" : "Fail";
                                  else if (tolOp === ">=") remark = cov >= tolVal ? "Pass" : "Fail";
                                  else remark = cov < tolVal ? "Pass" : "Fail";
                                }
                              } else if (row.cv) {
                                covDisplay = row.cv;
                              }
                              return (
                                <tr key={i}>
                                  <td style={cellStyle({ border: "0.1px solid #666", fontSize: "10px" })}>{row.kv || "-"}</td>
                                  <td style={cellStyle({ border: "0.1px solid #666", fontSize: "10px" })}>
                                    {row.mas || "-"}
                                  </td>
                                  {Array.from({ length: measCount }, (_, j) => {
                                    const raw = (row.outputs ?? [])[j];
                                    const display =
                                      raw != null ? (typeof raw === "object" && "value" in raw ? raw.value : String(raw)) : "-";
                                    return (
                                      <td key={j} style={cellStyle({ border: "0.1px solid #666", fontSize: "10px" })}>
                                        {display || "-"}
                                      </td>
                                    );
                                  })}
                                  <td style={cellStyle({ border: "0.1px solid #666", fontSize: "10px" })}>{avgDisplay}</td>
                                  <td style={cellStyle({ border: "0.1px solid #666", fontSize: "10px" })}>{covDisplay}</td>
                                  <td style={cellStyle({ border: "0.1px solid #666", fontSize: "10px" })}>{remark}</td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                        {testData.outputConsistency.tolerance && (
                          <p style={{ fontSize: "11px", marginTop: "2px" }}>
                            <strong>Acceptance Criteria:</strong> CoV{" "}
                            {testData.outputConsistency.tolerance.operator || "<"}{" "}
                            {testData.outputConsistency.tolerance.value || "0.05"}
                          </p>
                        )}
                      </div>
                    );
                  })()}
              </div>
            )}

            {/* 9. Tube Housing Leakage (Moved from Page 5) */}
            {testData.radiationLeakageLevel &&
              (testData.radiationLeakageLevel.leakageMeasurements?.length > 0 || testData.radiationLeakageLevel.fcd) && (
                <div className="mb-4 test-section">
                  <TestSectionTitle num={detailedSeq(9)} title="Tube Housing Leakage" />
                  <div style={{ marginBottom: "20px" }}>
                    <p style={{ fontSize: "10px", fontWeight: "bold", marginBottom: "10px" }}>Operating Parameters</p>
                    <table style={{ ...tableStyle, width: "100%" }}>
                      <thead>
                        <tr>
                          {["FDD (cm)", "kV", "mA", "Time (Sec)"].map((h) => (
                            <th
                              key={h}
                              style={cellStyle({ fontWeight: 700, border: "0.1px solid #666", padding: "1px 8px" })}
                            >
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td style={cellStyle({ border: "0.1px solid #666", padding: "1px 8px" })}>
                            {testData.radiationLeakageLevel.fcd || testData.radiationLeakageLevel.settings?.fcd || "100"}
                          </td>
                          <td style={cellStyle({ border: "0.1px solid #666", padding: "1px 8px" })}>
                            {testData.radiationLeakageLevel.kv || testData.radiationLeakageLevel.settings?.kv || "-"}
                          </td>
                          <td style={cellStyle({ border: "0.1px solid #666", padding: "1px 8px" })}>
                            {testData.radiationLeakageLevel.ma || testData.radiationLeakageLevel.settings?.ma || "-"}
                          </td>
                          <td style={cellStyle({ border: "0.1px solid #666", padding: "1px 8px" })}>
                            {testData.radiationLeakageLevel.time || testData.radiationLeakageLevel.settings?.time || "-"}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  <p style={{ fontSize: "10px", marginBottom: "4px" }}>
                    <strong>Workload:</strong> {testData.radiationLeakageLevel.workload || "-"} {testData.radiationLeakageLevel.workloadUnit || "mA in one hour"}
                  </p>

                  {testData.radiationLeakageLevel.leakageMeasurements?.length > 0 && (
                    <div style={{ marginTop: "15px" }}>
                      <p style={{ fontSize: "10px", fontWeight: "bold", marginBottom: "10px" }}>Radiation Leakage Measurements</p>
                      <table style={{ ...tableStyle, tableLayout: "fixed", width: "100%", fontSize: "9px", borderCollapse: "collapse" }}>
                        <colgroup>
                          <col style={{ width: "15%" }} />
                          <col style={{ width: "8%" }} />
                          <col style={{ width: "8%" }} />
                          <col style={{ width: "8%" }} />
                          <col style={{ width: "8%" }} />
                          <col style={{ width: "8%" }} />
                          <col style={{ width: "15%" }} />
                          <col style={{ width: "15%" }} />
                          <col style={{ width: "15%" }} />
                        </colgroup>
                        <thead>
                          <tr style={{ height: "20px" }}>
                            <th
                              rowSpan={2}
                              style={cellStyle({
                                border: "0.1px solid #666",
                                fontWeight: 700,
                                backgroundColor: "#f9f9f9",
                                color: "#000",
                                padding: "0",
                                verticalAlign: "middle",
                              })}
                            >
                              <div className="header-cell-simulated" style={{ fontWeight: 700 }}>Location</div>
                            </th>
                            <th
                              colSpan={5}
                              style={cellStyle({
                                border: "0.1px solid #666",
                                fontWeight: 700,
                                backgroundColor: "#f9f9f9",
                                color: "#000",
                                padding: "0",
                              })}
                            >
                              <div style={{ padding: "4px 2px", fontWeight: 700 }}>Exposure Level (mR/hr)</div>
                            </th>
                            <th
                              rowSpan={2}
                              style={cellStyle({
                                border: "0.1px solid #666",
                                fontWeight: 700,
                                backgroundColor: "#f9f9f9",
                                color: "#000",
                                padding: "0",
                                verticalAlign: "middle",
                              })}
                            >
                              <div className="header-cell-simulated" style={{ fontWeight: 700 }}>Result (mR in 1 hr)</div>
                            </th>
                            <th
                              rowSpan={2}
                              style={cellStyle({
                                border: "0.1px solid #666",
                                fontWeight: 700,
                                backgroundColor: "#f9f9f9",
                                color: "#000",
                                padding: "0",
                                verticalAlign: "middle",
                              })}
                            >
                              <div className="header-cell-simulated" style={{ fontWeight: 700 }}>Result (mGy in 1 hr)</div>
                            </th>
                            <th
                              rowSpan={2}
                              style={cellStyle({
                                border: "0.1px solid #666",
                                fontWeight: 700,
                                backgroundColor: "#f9f9f9",
                                color: "#000",
                                padding: "0",
                                verticalAlign: "middle",
                              })}
                            >
                              <div className="header-cell-simulated" style={{ fontWeight: 700 }}>Remarks</div>
                            </th>
                          </tr>
                          <tr style={{ height: "20px" }}>
                            {["Left", "Right", "Front", "Back", "Top"].map((h) => (
                              <th
                                key={h}
                                style={cellStyle({
                                  border: "0.1px solid #666",
                                  fontWeight: 700,
                                  backgroundColor: "#f9f9f9",
                                  color: "#000",
                                  padding: "0",
                                })}
                              >
                                <div style={{ padding: "4px 2px" }}>{h}</div>
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {testData.radiationLeakageLevel.leakageMeasurements.map((row: any, i: number) => {
                            const maValue = parseFloat(
                              testData.radiationLeakageLevel.ma || testData.radiationLeakageLevel.settings?.ma || "0"
                            );
                            const workloadValue = parseFloat(testData.radiationLeakageLevel.workload || "0");
                            const values = [row.left, row.right, row.front, row.back, row.top]
                              .map((v) => parseFloat(v) || 0)
                              .filter((v) => v > 0);
                            const rowMax = values.length > 0 ? Math.max(...values) : 0;
                            let calcMR = "-",
                              calcMGy = "-",
                              remark = row.remark || "-";
                            if (rowMax > 0 && maValue > 0 && workloadValue > 0) {
                              const resMR = (workloadValue * rowMax) / (60 * maValue);
                              calcMR = resMR.toFixed(3);
                              calcMGy = (resMR / 114).toFixed(4);
                              if (remark === "-" || !remark) {
                                remark =
                                  resMR / 114 <= (parseFloat(testData.radiationLeakageLevel.toleranceValue) || 1.0)
                                    ? "Pass"
                                    : "Fail";
                              }
                            }
                            return (
                              <tr key={i}>
                                <th
                                  scope="row"
                                  style={cellStyle({ border: "0.1px solid #666", fontSize: "9px", fontWeight: 700 })}
                                >
                                  {row.location || "-"}
                                </th>
                                {["left", "right", "front", "back", "top"].map((k) => (
                                  <td key={k} style={cellStyle({ border: "0.1px solid #666", fontSize: "9px" })}>
                                    {(row as any)[k] || "-"}
                                  </td>
                                ))}
                                <td style={cellStyle({ border: "0.1px solid #666", fontSize: "9px" })}>{calcMR}</td>
                                <td style={cellStyle({ border: "0.1px solid #666", fontSize: "9px" })}>{calcMGy}</td>
                                <td style={cellStyle({ border: "0.1px solid #666", fontSize: "9px" })}>{remark}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>

                      {(() => {
                        const leak = testData.radiationLeakageLevel;
                        const maValue = parseFloat(leak.ma || leak.settings?.ma || "0");
                        const workloadValue = parseFloat(leak.workload || "0");
                        const tolVal = parseFloat(leak.toleranceValue || "1") || 1;
                        const tolOpRaw = String(leak.toleranceOperator || "less than").trim().toLowerCase();
                        const tolSymbol =
                          tolOpRaw === ">" || tolOpRaw === "greater than" || tolOpRaw === "gt"
                            ? ">"
                            : tolOpRaw === "=" || tolOpRaw === "==" || tolOpRaw === "equals" || tolOpRaw === "equal to"
                              ? "="
                              : "<";
                        const getSummary = (locName: string) => {
                          let row: any;
                          if (locName === "Tube Housing") {
                            row = leak.leakageMeasurements?.find((m: any) => {
                              const loc = String(m.location || "").trim().toLowerCase();
                              return (
                                loc === "tube housing" ||
                                loc === "tube" ||
                                (loc.includes("tube") && !loc.includes("collimator"))
                              );
                            });
                          } else if (locName === "Collimator") {
                            row = leak.leakageMeasurements?.find((m: any) => {
                              const loc = String(m.location || "").trim().toLowerCase();
                              return loc === "collimator" || loc.includes("collimator");
                            });
                          } else {
                            row = leak.leakageMeasurements?.find((m: any) => m.location === locName);
                          }
                          if (!row) return null;
                          const vals = [row.left, row.right, row.front, row.back, row.top]
                            .map((v: any) => parseFloat(v) || 0)
                            .filter((v: number) => v > 0);
                          const rowMax = vals.length > 0 ? Math.max(...vals) : 0;
                          if (rowMax <= 0 || maValue <= 0 || workloadValue <= 0) return null;
                          const resMR = (workloadValue * rowMax) / (60 * maValue);
                          return { rowMax, resMR, resMGy: resMR / 114 };
                        };
                        const tubeSummary = getSummary("Tube Housing");
                        const collimatorSummary = getSummary("Collimator");
                        return (
                          <div style={{ marginTop: "10px" }}>
                            <div
                              style={{
                                border: "1px solid #888",
                                padding: "4px 8px",
                                marginBottom: "6px",
                                background: "#fafafa",
                              }}
                            >
                              <p style={{ fontSize: "10px", fontWeight: "bold", marginBottom: "2px" }}>
                                Calculation Formula:
                              </p>
                              <p
                                style={{
                                  fontSize: "10px",
                                  textAlign: "center",
                                  fontFamily: "monospace",
                                  border: "1px dashed #999",
                                  padding: "2px",
                                }}
                              >
                                Maximum Leakage (mR in 1 hr) = (Workload × Max Exposure) / (60 × mA)
                              </p>
                              <p style={{ fontSize: "9px", marginTop: "2px", color: "#555", fontStyle: "italic" }}>
                                Where: Workload = {workloadValue} mA in one hour | mA = {maValue} | 1 mGy = 114 mR
                              </p>
                            </div>
                            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                              {tubeSummary && (
                                <div
                                  style={{
                                    flex: 1,
                                    border: "0.1px solid #666",
                                    padding: "4px",
                                    fontSize: "10px",
                                    minWidth: "140px",
                                  }}
                                >
                                  <p style={{ fontWeight: "bold", marginBottom: "2px" }}>Tube Housing Summary:</p>
                                  <p>
                                    Max Measured: <strong>{tubeSummary.rowMax} mR/hr</strong>
                                  </p>
                                  <p>
                                    Result: ({workloadValue} × {tubeSummary.rowMax}) / (60 × {maValue}) ={" "}
                                    <strong>{tubeSummary.resMR.toFixed(3)} mR</strong>
                                  </p>
                                  <p>
                                    In mGy: {tubeSummary.resMR.toFixed(3)} / 114 ={" "}
                                    <strong>{tubeSummary.resMGy.toFixed(4)} mGy</strong>
                                  </p>
                                </div>
                              )}
                              {collimatorSummary && (
                                <div
                                  style={{
                                    flex: 1,
                                    border: "0.1px solid #666",
                                    padding: "4px",
                                    fontSize: "10px",
                                    minWidth: "140px",
                                  }}
                                >
                                  <p style={{ fontWeight: "bold", marginBottom: "2px" }}>Collimator Summary:</p>
                                  <p>
                                    Max Measured: <strong>{collimatorSummary.rowMax} mR/hr</strong>
                                  </p>
                                  <p>
                                    Result: ({workloadValue} × {collimatorSummary.rowMax}) / (60 × {maValue}) ={" "}
                                    <strong>{collimatorSummary.resMR.toFixed(3)} mR</strong>
                                  </p>
                                  <p>
                                    In mGy: {collimatorSummary.resMR.toFixed(3)} / 114 ={" "}
                                    <strong>{collimatorSummary.resMGy.toFixed(4)} mGy</strong>
                                  </p>
                                </div>
                              )}
                            </div>
                            <p
                              style={{
                                fontSize: "10px",
                                marginTop: "6px",
                                border: "0.1px solid #666",
                                padding: "2px 6px",
                              }}
                            >
                              <strong>Tolerance:</strong> Maximum Leakage Radiation Level at 1 meter from the Focus
                              should be {tolSymbol}{" "}
                              <strong>
                                {tolVal} mGy ({(tolVal * 114).toFixed(0)} mR) in one hour.
                              </strong>
                            </p>
                          </div>
                        );
                      })()}
                    </div>
                  )}
                </div>
              )}
          </div>
        </ReportPage>

        {/* PAGE 8 - DETAILED TEST RESULTS (PART 5) - Test 10 (Part 1 - Survey & Measured Levels) */}
        <ReportPage>
          <div className="report-pdf-last-main" style={{ width: "100%", flex: 1 }}>
            {/* 10. Radiation Protection Survey */}
            {testData.radiationProtectionSurvey && (
              <div className="mb-2 test-section">
                <TestSectionTitle num={detailedSeq(10)} title="Details of Radiation Protection Survey" />
                {(testData.radiationProtectionSurvey.surveyDate ||
                  testData.radiationProtectionSurvey.hasValidCalibration) && (
                    <div style={{ marginBottom: "8px" }}>
                      <p style={{ fontSize: "10px", fontWeight: "bold", marginBottom: "4px" }}>Survey Details</p>
                      <table style={tableStyle} className="compact-table">
                        <tbody>
                          <tr>
                            <th
                              scope="row"
                              style={cellStyle({
                                width: "60%",
                                border: "0.1px solid #666",
                                padding: "2px 6px",
                                fontWeight: 700,
                              })}
                            >
                              Date of Radiation Protection Survey
                            </th>
                            <td style={cellStyle({ border: "0.1px solid #666" })}>
                              {testData.radiationProtectionSurvey.surveyDate
                                ? formatDate(testData.radiationProtectionSurvey.surveyDate)
                                : "-"}
                            </td>
                          </tr>
                          <tr>
                            <th
                              scope="row"
                              style={cellStyle({ border: "0.1px solid #666", padding: "2px 6px", fontWeight: 700 })}
                            >
                              Whether Radiation Survey Meter used has Valid Calibration Certificate
                            </th>
                            <td style={cellStyle({ border: "0.1px solid #666" })}>
                              {testData.radiationProtectionSurvey.hasValidCalibration || "-"}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  )}
                {(testData.radiationProtectionSurvey.appliedCurrent || testData.radiationProtectionSurvey.appliedVoltage) && (
                  <div style={{ marginBottom: "8px" }}>
                    <p style={{ fontSize: "10px", fontWeight: "bold", marginBottom: "4px" }}>Equipment Setting</p>
                    <table style={tableStyle} className="compact-table">
                      <tbody>
                        {[
                          ["Applied Current (mA)", testData.radiationProtectionSurvey.appliedCurrent],
                          ["Applied Voltage (kV)", testData.radiationProtectionSurvey.appliedVoltage],
                          ["Exposure Time(s)", testData.radiationProtectionSurvey.exposureTime],
                          ["Workload (mA min/week)", testData.radiationProtectionSurvey.workload],
                        ].map(([label, val]) => (
                          <tr key={label}>
                            <th
                              scope="row"
                              style={cellStyle({
                                width: "50%",
                                border: "0.1px solid #666",
                                padding: "2px 6px",
                                fontWeight: 700,
                              })}
                            >
                              {label}
                            </th>
                            <td style={cellStyle({ border: "0.1px solid #666" })}>{val || "-"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                {testData.radiationProtectionSurvey.locations?.length > 0 && (
                  <div style={{ marginBottom: "6px" }}>
                    <p style={{ fontSize: "10px", fontWeight: "bold", marginBottom: "10px" }}>
                      Measured Maximum Radiation Levels (mR/hr) at different Locations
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
                        {testData.radiationProtectionSurvey.locations.map((loc: any, i: number) => (
                          <tr key={i}>
                            <td style={cellStyle({ border: "0.1px solid #666", padding: "2px 6px" })}>
                              {loc.location || "-"}
                            </td>
                            <td style={cellStyle({ border: "0.1px solid #666" })}>
                              {loc.mRPerHr ? `${loc.mRPerHr} mR/hr` : "-"}
                            </td>
                            <td style={cellStyle({ border: "0.1px solid #666" })}>
                              {loc.mRPerWeek ? `${loc.mRPerWeek} mR/week` : "-"}
                            </td>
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

        {/* PAGE 9 - DETAILED TEST RESULTS (PART 6) - Test 10 (Part 2 - Summary) */}
        <ReportPage>
          <div className="report-pdf-last-main" style={{ width: "100%", flex: 1 }}>
            {testData.radiationProtectionSurvey && (
              <div className="mb-4 test-section">
                <div style={{ marginBottom: "20px" }}>
                  <p style={{ fontSize: "10px", fontWeight: "bold", marginBottom: "10px" }}>Calculation Formula</p>
                  <table style={tableStyle} className="compact-table">
                    <tbody>
                      <tr>
                        <td style={cellStyle({ border: "0.1px solid #666", padding: "2px 6px" })}>
                          Maximum Radiation level/week (mR/wk) = Work Load X Max. Radiation Level (mR/hr) / (60 X mA used
                          for measurement)
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                {testData.radiationProtectionSurvey.locations?.length > 0 &&
                  (() => {
                    const workerLocs = testData.radiationProtectionSurvey.locations.filter(
                      (loc: any) => loc.category === "worker"
                    );
                    const publicLocs = testData.radiationProtectionSurvey.locations.filter(
                      (loc: any) => loc.category === "public"
                    );
                    const maxWorkerLoc = workerLocs.reduce(
                      (max: any, loc: any) =>
                        (parseFloat(loc.mRPerWeek) || 0) > (parseFloat(max.mRPerWeek) || 0) ? loc : max,
                      workerLocs[0] || { mRPerHr: "", location: "" }
                    );
                    const maxPublicLoc = publicLocs.reduce(
                      (max: any, loc: any) =>
                        (parseFloat(loc.mRPerWeek) || 0) > (parseFloat(max.mRPerWeek) || 0) ? loc : max,
                      publicLocs[0] || { mRPerHr: "", location: "" }
                    );
                    const maxWorkerWeekly = Math.max(
                      ...workerLocs.map((r: any) => parseFloat(r.mRPerWeek) || 0),
                      0
                    ).toFixed(3);
                    const maxPublicWeekly = Math.max(
                      ...publicLocs.map((r: any) => parseFloat(r.mRPerWeek) || 0),
                      0
                    ).toFixed(3);
                    const workerResult =
                      parseFloat(maxWorkerWeekly) > 0 ? (parseFloat(maxWorkerWeekly) <= 40 ? "Pass" : "Fail") : "";
                    const publicResult =
                      parseFloat(maxPublicWeekly) > 0 ? (parseFloat(maxPublicWeekly) <= 2 ? "Pass" : "Fail") : "";
                    return (
                      <div style={{ marginBottom: "20px" }}>
                        <p style={{ fontSize: "10px", fontWeight: "bold", marginBottom: "10px" }}>
                          Summary of Maximum Radiation Level/week (mR/wk)
                        </p>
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
                              <td style={cellStyle({ border: "0.1px solid #666" })}>
                                {maxWorkerWeekly || "0.000"} mR/week
                              </td>
                              <td style={cellStyle({ border: "0.1px solid #666" })}>{workerResult || "-"}</td>
                            </tr>
                            <tr>
                              <th scope="row" style={cellStyle({ border: "0.1px solid #666", fontWeight: 700 })}>
                                For Public
                              </th>
                              <td style={cellStyle({ border: "0.1px solid #666" })}>
                                {maxPublicWeekly || "0.000"} mR/week
                              </td>
                              <td style={cellStyle({ border: "0.1px solid #666" })}>{publicResult || "-"}</td>
                            </tr>
                          </tbody>
                        </table>
                        <div style={{ marginTop: "4px", fontSize: "10px" }}>
                          {maxWorkerLoc.mRPerHr && parseFloat(maxWorkerLoc.mRPerHr) > 0 && (
                            <div style={{ border: "1px solid #ccc", padding: "3px 6px", marginBottom: "3px" }}>
                              <p style={{ fontWeight: "bold" }}>
                                Calculation for Maximum Radiation Level/week (For Radiation Worker):
                              </p>
                              <p>
                                <strong>Location:</strong> {maxWorkerLoc.location}
                              </p>
                              <p>
                                <strong>Formula:</strong> ({testData.radiationProtectionSurvey.workload || "—"} ×{" "}
                                {maxWorkerLoc.mRPerHr || "—"}) / (60 ×{" "}
                                {testData.radiationProtectionSurvey.appliedCurrent || "—"}) = {maxWorkerWeekly} mR/week
                              </p>
                            </div>
                          )}
                          {maxPublicLoc.mRPerHr && parseFloat(maxPublicLoc.mRPerHr) > 0 && (
                            <div style={{ border: "1px solid #ccc", padding: "3px 6px", marginBottom: "3px" }}>
                              <p style={{ fontWeight: "bold" }}>
                                Calculation for Maximum Radiation Level/week (For Public):
                              </p>
                              <p>
                                <strong>Location:</strong> {maxPublicLoc.location}
                              </p>
                              <p>
                                <strong>Formula:</strong> ({testData.radiationProtectionSurvey.workload || "—"} ×{" "}
                                {maxPublicLoc.mRPerHr || "—"}) / (60 ×{" "}
                                {testData.radiationProtectionSurvey.appliedCurrent || "—"}) = {maxPublicWeekly} mR/week
                              </p>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })()}
                <div style={{ marginBottom: "20px" }}>
                  <p style={{ fontSize: "10px", fontWeight: "bold", marginBottom: "10px" }}>Permissible Limit</p>
                  <table style={tableStyle} className="compact-table">
                    <tbody>
                      <tr>
                        <th
                          scope="row"
                          style={cellStyle({ width: "50%", border: "0.1px solid #666", padding: "2px 6px", fontWeight: 700 })}
                        >
                          For location of Radiation Worker
                        </th>
                        <td style={cellStyle({ border: "0.1px solid #666" })}>20 mSv in a year (40 mR/week)</td>
                      </tr>
                      <tr>
                        <th
                          scope="row"
                          style={cellStyle({ border: "0.1px solid #666", padding: "2px 6px", fontWeight: 700 })}
                        >
                          For Location of Member of Public
                        </th>
                        <td style={cellStyle({ border: "0.1px solid #666" })}>1 mSv in a year (2mR/week)</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {Object.values(testData).every((v) => !v) && (
              <p className="text-center text-gray-500" style={{ marginTop: "32px", fontSize: "14px" }}>
                No detailed test results available for this report.
              </p>
            )}
          </div>
        </ReportPage>

        {/* PAGE 10 - Declaration + Final Signatures */}
        <ReportPage isLast>
          <div className="report-pdf-last-main" style={{ width: "100%", flex: 1, display: "flex", flexDirection: "column" }}>
            <ReportPdfPageDeclaration
              qaTestDate={formatDate(report.testDate || "")}
              customerCity={placeValue}
              qrCode={report.qrCode}
              engineerId={report.engineerId}
              engineerName={report.engineerNameRPId}
              rpId={report.rpId}
              reportStatus={report.reportStatus}
              authorizedSignatoryName={report.authorizedSignatoryName}
              authorizedSignatorySignature={report.authorizedSignatorySignature}
            />
          </div>
        </ReportPage>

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

        /* PDF-ONLY ADJUSTMENTS: html2canvas tends to sink text, so we push it up in the PDF */
        .is-generating-pdf td,
        .is-generating-pdf th {
          padding-top: 4px !important;
          padding-bottom: 12px !important;
        }

        /* Specific fix for simulated merged headers in Section 9 */
        .header-cell-simulated {
          padding-top: 5px; /* Centered in UI (20px row height - 10px text / 2) */
          padding-bottom: 0px;
        }
        .is-generating-pdf .header-cell-simulated {
          padding-top: 0px; /* Pushed up in PDF */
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
        .fixed-report-pdf .report-pdf-last-main {
          flex: 1 1 auto !important;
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
      </div>
    </>
  );
};

export default ViewServiceReportRadiographyFixed;
