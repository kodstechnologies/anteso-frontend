import type React from "react"
import { useEffect, useState } from "react"
import * as Yup from "yup"
import { FieldArray, Field, Form, Formik, ErrorMessage, type FieldProps } from "formik"
import { Link, useNavigate } from "react-router-dom"
import Select from "react-select"
import { showMessage } from "../../components/common/ShowMessage"
import { addEnquiry, allEmployees, getAllStates } from "../../api/index" // Update this path
import logo from '../../assets/logo/anteso-logo2.png'
import ShowSuccess from '../../components/common/ShowSuccess'
import AnimatedTrashIcon from "../../components/common/AnimatedTrashIcon"
// import SuccessAlert from "../../components/common/ShowSuccess"

// Define interfaces
interface OptionType {
    value: string
    label: string
}

type StateType = {
    _id: string;
    name: string; // assuming backend sends `name` for state
};
interface MultiSelectFieldProps {
    name: string
    options: OptionType[]
}

interface Service {
    machineType: string
    equipmentNo: string
    workType: string[]
    machineModel: string
    quantity: any
}

interface FormValues {
    hospitalName: string
    fullAddress: string
    city: string
    district: string
    state: string
    pinCode: string
    branch: string
    contactPerson: string
    emailAddress: string
    contactNumber: string
    designation: string
    specialInstructions: string
    services: Service[]
    additionalServices: Record<
        string,
        { description: string } | undefined
    >
    attachment: File | null

}

// Custom component for multi-select field
const MultiSelectField: React.FC<MultiSelectFieldProps> = ({ name, options }) => (
    <Field name={name}>
        {({ field, form }: FieldProps) => (
            <div>
                <Select
                    isMulti
                    options={options}
                    className="w-full" // makes it fill the container
                    classNamePrefix="select"
                    value={options.filter((option) => field.value?.includes(option.value))}
                    onChange={(selectedOptions) =>
                        form.setFieldValue(name, selectedOptions ? selectedOptions.map((option: OptionType) => option.value) : [])
                    }
                    onBlur={() => form.setFieldTouched(name, true)}
                    menuPortalTarget={document.body}
                    styles={{
                        control: (base, state) => ({
                            ...base,
                            minHeight: "38px",
                            fontSize: "0.875rem",
                            padding: "0px 4px",
                            borderColor: state.isFocused ? "#3b82f6" : base.borderColor,
                            boxShadow: state.isFocused ? "0 0 0 0px #3b82f6" : base.boxShadow,
                        }),
                        menuPortal: (base) => ({ ...base, zIndex: 9999 }),
                    }}
                />
                <div className="h-4">
                    <ErrorMessage name={name} component="div" className="text-red-500 text-sm" />
                </div>
            </div>
        )}
    </Field>
)

// Constants
const serviceOptions: string[] = [
    "INSTITUTE REGISTRATION",
    "RSO REGISTRATION, NOMINATION & APPROVAL",
    "DECOMMISSIONING, PRE OWNED PROCUREMENT, QA & LICENSE",
    "PROCUREMENT",
    "TLD BADGE",
    "LEAD SHEET",
    "LEAD GLASS",
    "LEAD APRON",
    "THYROID SHIELD",
    "GONAD SHIELD",
    "OTHERS",
]

const machineOptions: OptionType[] = [
    "Radiography (Fixed)",
    "Radiography (Mobile)",
    "Radiography (Portable)",
    "Radiography and Fluoroscopy",
    "Interventional Radiology",
    "C-Arm",
    "O-Arm",
    "Computed Tomography",
    "Mammography",
    "Dental Cone Beam CT",
    "Ortho Pantomography (OPG)",
    "Dental (Intra Oral)",
    "Dental (Hand-held)",
    "Bone Densitometer (BMD)",
    "KV Imaging (OBI)",
    "Radiography (Mobile) with HT",
    "Lead Apron/Thyroid Shield/Gonad Shield",
    "Others",
].map((label) => ({ label, value: label }))

const specialInstructionsOptions: string[] = [
    "Immediantely (within 1-2 days)",
    "Urgent (Within a week)",
    "Soon (Within 2-3 weeks)",
    "Not urgent (just exploring)",
]

const workTypeOptions: OptionType[] = [
    { value: "Quality Assurance Test", label: "Quality Assurance Test" },
    { value: "License for Operation", label: "License for Operation" },
    { value: "Decommissioning", label: "Decommissioning" },
    { value: "Decommissioning and Recommissioning", label: "Decommissioning and Recommissioning" },
]

const AddEnquiry: React.FC = () => {
    const navigate = useNavigate()
    const [isSubmitting, setIsSubmitting] = useState(false)
    const [employeeOptions, setEmployeeOptions] = useState<{ label: string; value: string }[]>([]);
    const [states, setStates] = useState<StateType[]>([]);
    const [loading, setLoading] = useState(true);
    // useEffect(() => {
    //     const fetchEmployees = async () => {
    //         try {
    //             const data = await allEmployees();

    //             const options = data.map((emp: any) => ({
    //                 label: `${emp.name} - employee`, // Add suffix here
    //                 value: emp._id, // Use _id as the unique identifier
    //             }));

    //             setEmployeeOptions(options);
    //         } catch (err) {
    //             console.error('Failed to load employees', err);
    //         }
    //     };

    //     fetchEmployees();
    // }, []);


    useEffect(() => {
        const fetchStates = async () => {
            try {
                const res = await getAllStates();
                setStates(res.data.data); // backend response shape (adjust key if needed)
            } catch (error) {
                console.error("Failed to fetch states:", error);
            } finally {
                setLoading(false);
            }
        };

        fetchStates();
    }, []);
    // Yup validation schema
    const SubmittedForm = Yup.object().shape({
        // leadOwner: Yup.string().required("Please fill the Field"),
        hospitalName: Yup.string().required("Please fill the Field"),
        fullAddress: Yup.string().required("Please fill the Field"),
        city: Yup.string().required("Please fill the Field"),
        district: Yup.string(),
        state: Yup.string().required("Please fill the Field"),
        pinCode: Yup.string().required("Please fill the Field"),
        branch: Yup.string(),
        contactPerson: Yup.string().required("Please fill the Field"),
        emailAddress: Yup.string().email("Invalid email").required("Please fill the Email"),
        contactNumber: Yup.string()
            .matches(/^[0-9]{10}$/, "Phone number must be exactly 10 digits")
            .required("Please fill the Field"),
        designation: Yup.string().required("Please fill the Field"),
        specialInstructions: Yup.string(),
        services: Yup.array()
            .of(
                Yup.object().shape({
                    machineType: Yup.string().required("Required"),
                    equipmentNo: Yup.string(),
                    workType: Yup.array().min(1, "At least one work type is required"),
                    machineModel: Yup.string(),
                    quantity: Yup.number()               // ← NEW
                        .typeError("Must be a number")
                        .positive("Must be greater than 0")
                        .integer("Must be a whole number")
                        .required("Quantity is required"),
                })
            )
            .min(1, "At least one service is required"),
        // .test(
        //     "unique-machineType",
        //     "Each Machine Type must be unique",
        //     (services) => {
        //         if (!services) return true;
        //         const machineTypes = services.map(s => s.machineType);
        //         const uniqueTypes = new Set(machineTypes);
        //         return uniqueTypes.size === machineTypes.length;
        //     }
        // ),
        additionalServices: Yup.object().shape(
            serviceOptions.reduce((schema, service) => {
                return {
                    ...schema,
                    [service]: Yup.object({
                        description: Yup.string().nullable(),
                    }).nullable(),
                }
            }, {})
        ),
    })
    // Form submission handler
    const [successMessage, setSuccessMessage] = useState<string | null>(null);
    const submitForm = async (values: FormValues, { setSubmitting, resetForm }: any) => {
        try {
            setIsSubmitting(true);

            const formData = new FormData();

            // 🔹 Append all normal fields
            Object.keys(values).forEach((key) => {
                if (key !== "attachment" && key !== "services" && key !== "additionalServices") {
                    formData.append(key, (values as any)[key]);
                }
            });

            // 🔹 Append services (stringify JSON)
            formData.append("services", JSON.stringify(values.services));

            // 🔹 Append additional services (stringify JSON)
            formData.append("additionalServices", JSON.stringify(values.additionalServices));

            // 🔹 Append file if present
            if (values.attachment) {
                formData.append("attachment", values.attachment, values.attachment.name);
            }

            const response = await addEnquiry(formData);

            const data = response?.data;
            if (data?.existingCustomer) {
                showMessage("Customer already exists. Please enquire via mobile app.", "warning");
            } else {
                const enquiryId = data?.enquiryId || "ENQ-UNKNOWN";
                setSuccessMessage(`Enquiry submitted successfully! Enquiry ID: ${enquiryId}`);
                resetForm();
            }
        } catch (error: any) {
            console.error("Error submitting enquiry:", error);
            // ✅ Enhanced error handling for duplicate key errors
            const isDuplicateEmailError = error?.response?.data?.errors?.some((errMsg: string) =>
                errMsg.includes('duplicate key error') && errMsg.includes('email')
            );
            if (isDuplicateEmailError) {
                showMessage(
                    "A customer with this email address already exists. Please use a different email or contact support for assistance.",
                    "error"
                );
            } else {
                showMessage(error?.response?.data?.message || error?.message || "Failed to submit enquiry. Please try again.", "error");
            }
        } finally {
            setIsSubmitting(false);
            setSubmitting(false);
        }
    };






    return (
        <div className="fixed w-[100vw] h-[100vh] left-0 top-0 z-50 sm:px-20 sm:py-4 overflow-y-scroll bg-white">
            <div className="flex items-center gap-3 mt-4 mb-8">
                <img src={logo} alt="Anteso Logo" className="h-20" />
                {/* <span className="text-3xl font-bold text-gray-800">anteso</span> */}
            </div>
            {/* <ol className="flex text-gray-500 font-semibold dark:text-white-dark mb-4">
                <li>
                    <Link to="/" className="hover:text-gray-500/70 dark:hover:text-white-dark/70">
                        Dashboard
                    </Link>
                </li>
                <li className="before:w-1 before:h-1 before:rounded-full before:bg-primary before:inline-block before:relative before:-top-0.5 before:mx-4">
                    <Link to="/admin/enquiry" className="text-primary">
                        Enquiry
                    </Link>
                </li>
                <li className="before:w-1 before:h-1 before:rounded-full before:bg-primary before:inline-block before:relative before:-top-0.5 before:mx-4">
                    <Link to="#" className="hover:text-gray-500/70 dark:hover:text-white-dark/70">
                        Add Enquiry
                    </Link>
                </li>
            </ol> */}
            <h5 className="font-semibold text-lg mb-4">Enquiry Form</h5>
            <Formik
                initialValues={{
                    // leadOwner: "",
                    hospitalName: "",
                    fullAddress: "",
                    city: "",
                    district: "",
                    state: "",
                    pinCode: "",
                    branch: "",
                    contactPerson: "",
                    emailAddress: "",
                    contactNumber: "",
                    designation: "",
                    specialInstructions: "",
                    services: [{ machineType: "", equipmentNo: "", workType: [], machineModel: "", quantity: "" }],
                    additionalServices: serviceOptions.reduce(
                        (acc, service) => {
                            acc[service] = undefined
                            return acc
                        },
                        {} as Record<string, { description: string } | undefined>, // ✅ correct type
                    ),
                    attachment: null,
                }}
                validationSchema={SubmittedForm}
                onSubmit={submitForm}
            >
                {({ errors, submitCount, values, setFieldValue, isSubmitting: formikSubmitting }) => (
                    <Form className="space-y-5">
                        {/* Basic Details */}
                        {successMessage && (
                            <ShowSuccess
                                message={successMessage}
                                onClose={() => setSuccessMessage(null)}
                            />
                        )}
                        <div className="panel">
                            <h5 className="font-semibold text-lg mb-4">Basic Details</h5>
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-5 mb-4">
                                {/* <div className={submitCount && errors.leadOwner ? "has-error" : submitCount ? "has-success" : ""}>
                                    <label htmlFor="leadOwner">Lead Owner</label>
                                    <Field as="select" name="leadOwner" className="form-input">
                                        <option value="">Select Lead Owner</option>
                                        {employeeOptions.map((emp) => (
                                            <option key={emp.value} value={emp.value}>
                                                {emp.label}
                                            </option>
                                        ))}
                                    </Field>
                                    {submitCount && errors.leadOwner ? (
                                        <div className="text-danger mt-1">{errors.leadOwner}</div>
                                    ) : null}
                                </div> */}

                                <div className={submitCount && errors.hospitalName ? "has-error" : submitCount ? "has-success" : ""}>
                                    <label htmlFor="hospitalName">Hospital Name</label>
                                    <Field
                                        name="hospitalName"
                                        type="text"
                                        id="hospitalName"
                                        placeholder="Enter Hospital Name"
                                        className="form-input"
                                    />
                                    {submitCount && errors.hospitalName ? (
                                        <div className="text-danger mt-1">{errors.hospitalName}</div>
                                    ) : null}
                                </div>
                                <div className={submitCount && errors.fullAddress ? "has-error" : submitCount ? "has-success" : ""}>
                                    <label htmlFor="fullAddress">Full Address</label>
                                    <Field
                                        name="fullAddress"
                                        type="text"
                                        id="fullAddress"
                                        placeholder="Enter Full Address"
                                        className="form-input"
                                    />
                                    {submitCount && errors.fullAddress ? (
                                        <div className="text-danger mt-1">{errors.fullAddress}</div>
                                    ) : null}
                                </div>
                                <div className={submitCount && errors.city ? "has-error" : submitCount ? "has-success" : ""}>
                                    <label htmlFor="city">City</label>
                                    <Field name="city" type="text" id="city" placeholder="Enter City Name" className="form-input" />
                                    {submitCount && errors.city ? <div className="text-danger mt-1">{errors.city}</div> : null}
                                </div>
                                <div className={submitCount && errors.district ? "has-error" : submitCount ? "has-success" : ""}>
                                    <label htmlFor="district">District</label>
                                    <Field
                                        name="district"
                                        type="text"
                                        id="district"
                                        placeholder="Enter District Name"
                                        className="form-input"
                                    />
                                    {submitCount && errors.district ? <div className="text-danger mt-1">{errors.district}</div> : null}
                                </div>
                                <div
                                    className={
                                        submitCount && errors.state ? "has-error" : submitCount ? "has-success" : ""
                                    }
                                >
                                    <label htmlFor="state">State</label>
                                    <Field
                                        as="select"
                                        name="state"
                                        id="state"
                                        className="form-input"
                                        disabled={loading}
                                    >
                                        <option value="">Select State</option>
                                        {states.map((st, index) => (
                                            <option key={index} value={String(st)}>
                                                {String(st)}
                                            </option>
                                        ))}
                                    </Field>
                                    {submitCount && errors.state ? (
                                        <div className="text-danger mt-1">{errors.state}</div>
                                    ) : null}
                                </div>

                                <div className={submitCount && errors.pinCode ? "has-error" : submitCount ? "has-success" : ""}>
                                    <label htmlFor="pinCode">PIN Code</label>
                                    <Field
                                        name="pinCode"
                                        type="text"
                                        id="pinCode"
                                        placeholder="Enter PIN Code"
                                        className="form-input"
                                        maxLength={6} // ✅ Prevent more than 6 digits
                                        onInput={(e: React.ChangeEvent<HTMLInputElement>) => {
                                            e.target.value = e.target.value.replace(/[^0-9]/g, ""); // ✅ Allow only numbers
                                        }}
                                    />
                                    {submitCount && errors.pinCode ? (
                                        <div className="text-danger mt-1">{errors.pinCode}</div>
                                    ) : null}
                                </div>

                                <div className={submitCount && errors.branch ? "has-error" : submitCount ? "has-success" : ""}>
                                    <label htmlFor="branch">Branch Name</label>
                                    <Field name="branch" type="text" id="branch" placeholder="Enter Branch Name" className="form-input" />
                                    {submitCount && errors.branch ? <div className="text-danger mt-1">{errors.branch}</div> : null}
                                </div>
                                <div className={submitCount && errors.contactPerson ? "has-error" : submitCount ? "has-success" : ""}>
                                    <label htmlFor="contactPerson">Contact Person Name</label>
                                    <Field
                                        name="contactPerson"
                                        type="text"
                                        id="contactPerson"
                                        placeholder="Enter Contact Person Name"
                                        className="form-input"
                                    />
                                    {submitCount && errors.contactPerson ? (
                                        <div className="text-danger mt-1">{errors.contactPerson}</div>
                                    ) : null}
                                </div>
                                <div className={submitCount && errors.emailAddress ? "has-error" : submitCount ? "has-success" : ""}>
                                    <label htmlFor="emailAddress">Email Address</label>
                                    <Field
                                        name="emailAddress"
                                        type="text"
                                        id="emailAddress"
                                        placeholder="Enter Email Address"
                                        className="form-input"
                                    />
                                    {submitCount && errors.emailAddress ? (
                                        <div className="text-danger mt-1">{errors.emailAddress}</div>
                                    ) : null}
                                </div>
                                <div className={submitCount && errors.contactNumber ? "has-error" : submitCount ? "has-success" : ""}>
                                    <label htmlFor="contactNumber">Contact Number</label>
                                    <Field
                                        name="contactNumber"
                                        type="text"
                                        id="contactNumber"
                                        placeholder="Enter Contact Number"
                                        className="form-input"
                                        maxLength={10} // ✅ Prevent more than 10 digits
                                        onInput={(e: React.ChangeEvent<HTMLInputElement>) => {
                                            e.target.value = e.target.value.replace(/[^0-9]/g, ""); // ✅ Allow only numbers
                                        }}
                                    />
                                    {submitCount && errors.contactNumber ? (
                                        <div className="text-danger mt-1">{errors.contactNumber}</div>
                                    ) : null}
                                </div>
                                <div className={submitCount && errors.designation ? "has-error" : submitCount ? "has-success" : ""}>
                                    <label htmlFor="designation">Designation</label>
                                    <Field
                                        name="designation"
                                        type="text"
                                        id="designation"
                                        placeholder="Enter Designation"
                                        className="form-input"
                                    />
                                    {submitCount && errors.designation ? (
                                        <div className="text-danger mt-1">{errors.designation}</div>
                                    ) : null}
                                </div>
                            </div>
                        </div>

                        {/* Services Section */}
                        <div className="panel">
                            <h5 className="font-semibold text-lg mb-4">Services</h5>
                            <FieldArray name="services">
                                {({ push, remove }) => (
                                    <>
                                        {values.services.map((_, index) => (
                                            <div key={index} className="grid grid-cols-1 md:grid-cols-12 gap-4 mb-4 items-end">
                                                {/* Machine Type */}
                                                <div className="md:col-span-4">
                                                    <label className="text-sm font-semibold text-gray-700">Machine Type</label>
                                                    <Field as="select" name={`services.${index}.machineType`} className="form-select w-full">
                                                        <option value="">Select Machine Type</option>
                                                        {machineOptions.map((option) => (
                                                            <option key={option.value} value={option.value}>
                                                                {option.label}
                                                            </option>
                                                        ))}
                                                    </Field>
                                                    <div className="h-4">
                                                        <ErrorMessage
                                                            name={`services.${index}.machineType`}
                                                            component="div"
                                                            className="text-red-500 text-sm"
                                                        />
                                                    </div>
                                                </div>
                                                {/* Quantity */}
                                                <div className="md:col-span-2">
                                                    <label className="text-sm font-semibold text-gray-700">Quantity</label>
                                                    <Field
                                                        type="number"
                                                        name={`services.${index}.quantity`}
                                                        placeholder="Qty"
                                                        min="1"
                                                        className="form-input w-full"
                                                    />
                                                    <div className="h-4">
                                                        <ErrorMessage
                                                            name={`services.${index}.quantity`}
                                                            component="div"
                                                            className="text-red-500 text-sm"
                                                        />
                                                    </div>
                                                </div>
                                                {/* equipment/document No. */}
                                                <div className="md:col-span-2">
                                                    <label className="text-sm font-semibold text-gray-700">Equipment ID/Serial No.</label>
                                                    <Field
                                                        type="text"
                                                        name={`services.${index}.equipmentNo`}
                                                        placeholder="Enter Equipment ID/Serial No."
                                                        className="form-input w-full"
                                                    />
                                                    <div className="h-4">
                                                        <ErrorMessage
                                                            name={`services.${index}.equipmentNo`}
                                                            component="div"
                                                            className="text-red-500 text-sm"
                                                        />
                                                    </div>
                                                </div>
                                                {/* Work Type */}
                                                <div className="md:col-span-4">
                                                    <label className="text-sm font-semibold text-gray-700">Type Of Work</label>
                                                    <MultiSelectField name={`services.${index}.workType`} options={workTypeOptions} />
                                                </div>
                                                <div className="md:col-span-2">
                                                    <label className="text-sm font-semibold text-gray-700">Machine Model</label>
                                                    <Field
                                                        type="text"
                                                        name={`services.${index}.machineModel`}
                                                        placeholder="Enter Machine Model"
                                                        className="form-input w-full"
                                                    />
                                                    <div className="h-4">
                                                        <ErrorMessage
                                                            name={`services.${index}.machineModel`}
                                                            component="div"
                                                            className="text-red-500 text-sm"
                                                        />
                                                    </div>
                                                </div>
                                                {/* Remove Button */}
                                                {values.services.length > 1 && (
                                                    <div className="md:col-span-12 flex justify-end">
                                                        <AnimatedTrashIcon onClick={() => remove(index)} />
                                                    </div>
                                                )}
                                            </div>
                                        ))}
                                        {errors.services && typeof errors.services === 'string' && (
                                            <div className="text-red-500 text-sm">{errors.services}</div>
                                        )}
                                        {/* Add Another Machine */}
                                        <button
                                            type="button"
                                            onClick={() => push({ machineType: "", equipmentNo: "", workType: [], machineModel: "", quantity: "" })}
                                            className="btn btn-primary w-full sm:w-auto"
                                        >
                                            + Add Another Machine
                                        </button>
                                    </>
                                )}
                            </FieldArray>
                        </div>

                        {/* Additional Services */}
                        {/* Additional Services */}
                        <div className="panel">
                            <h5 className="font-semibold text-lg mb-4">Additional Services</h5>
                            {serviceOptions.map((service) => (
                                <div
                                    key={service}
                                    className="grid grid-cols-1 sm:grid-cols-5 items-start gap-4 py-2 border-b border-gray-200"
                                >
                                    {/* Checkbox */}
                                    <div className="flex items-center gap-2 sm:col-span-2">
                                        <input
                                            type="checkbox"
                                            checked={values.additionalServices[service] !== undefined}
                                            onChange={() => {
                                                if (values.additionalServices[service] !== undefined) {
                                                    setFieldValue(`additionalServices.${service}`, undefined)
                                                } else {
                                                    setFieldValue(`additionalServices.${service}`, {
                                                        description: "",
                                                        totalAmount: 0,
                                                    })
                                                }
                                            }}
                                            className={`form-checkbox h-5 w-5 transition-colors duration-200 ${values.additionalServices[service] !== undefined
                                                ? "text-blue-600"
                                                : "text-gray-400"
                                                }`}
                                        />
                                        <span>{service}</span>
                                    </div>

                                    {/* If checked, show inputs */}
                                    {values.additionalServices[service] !== undefined && (
                                        <div className="sm:col-span-3">
                                            <Field
                                                type="text"
                                                name={`additionalServices.${service}.description`}
                                                placeholder="Enter description..."
                                                className="form-input w-full"
                                            />
                                        </div>
                                    )}

                                </div>
                            ))}
                        </div>


                        {/* specialInstructions */}
                        <div className="panel">
                            <h5 className="font-semibold text-lg mb-4">Special Instructions</h5>
                            {/* Side-by-side layout */}
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                {/* Special Instructions Field */}
                                <div className={submitCount && errors.specialInstructions ? "has-error" : submitCount ? "has-success" : ""}>
                                    <label htmlFor="specialInstructions" className="block mb-1 font-medium">
                                        Special Instructions
                                    </label>
                                    <Field
                                        name="specialInstructions"
                                        type="text"
                                        id="specialInstructions"
                                        placeholder="Enter special instruction"
                                        className="form-input"
                                    />
                                    {submitCount > 0 && errors.specialInstructions && <p className="text-red-500 text-sm mt-1">{errors.specialInstructions}</p>}
                                </div>
                                {/* Attachment Upload Field */}
                                <div className={submitCount && errors.attachment ? "has-error" : submitCount ? "has-success" : ""}>
                                    <label htmlFor="attachment" className="block mb-1 font-medium">
                                        Attach QA Requirement List
                                    </label>
                                    <input
                                        type="file"
                                        name="attachment"
                                        onChange={(event) => {
                                            setFieldValue("attachment", event.currentTarget.files?.[0] || null);
                                        }}
                                        className="form-input"
                                    />
                                    {submitCount > 0 && errors.attachment && <div className="text-danger mt-1">{errors.attachment}</div>}
                                </div>
                            </div>
                        </div>

                        {/* Submit Button */}
                        <div className="w-full mb-6 flex justify-end">
                            <button type="submit" className="btn btn-success mt-4" disabled={isSubmitting || formikSubmitting}>
                                {isSubmitting ? "Submitting..." : "Submit Enquiry"}
                            </button>
                        </div>
                    </Form>
                )}
            </Formik>
        </div>
    )
}

export default AddEnquiry