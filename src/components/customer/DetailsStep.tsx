"use client";

import { useState, type FormEvent } from "react";
import { ArrowRight01Icon } from "@hugeicons/core-free-icons";
import { Button } from "@/components/Button";
import { Input } from "@/components/Input";
import { Textarea } from "@/components/Textarea";
import { TRUCK_TYPE_LABELS, type TruckType } from "@/lib/driver/trucks";
import styles from "./CustomerFlow.module.css";

export type TowDetails = {
  vehicleReg: string;
  vehicleModel: string;
  problem: string;
  type: TruckType;
};

const truckTypes: TruckType[] = ["flatbed", "hook"];
const typeDescriptions: Record<TruckType, string> = {
  flatbed: "The whole car rides on the bed",
  hook: "One end lifted for simple breakdowns",
};

export function DetailsStep({
  details,
  onChange,
  onContinue,
}: {
  details: TowDetails;
  onChange: (details: TowDetails) => void;
  onContinue: () => void;
}) {
  const [errors, setErrors] = useState<{
    vehicleReg?: string;
    vehicleModel?: string;
    problem?: string;
  }>({});

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const vehicleReg = details.vehicleReg.trim();
    const vehicleModel = details.vehicleModel.trim();
    const problem = details.problem.trim();

    const nextErrors: typeof errors = {};
    if (vehicleReg.length < 2) nextErrors.vehicleReg = "Enter the vehicle registration.";
    if (vehicleModel.length < 2) nextErrors.vehicleModel = "Enter the vehicle model.";
    if (problem.length < 5) nextErrors.problem = "Describe the problem in a few words.";

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length === 0) onContinue();
  }

  return (
    <form className={styles.step} onSubmit={handleSubmit} noValidate>
      <div className={styles.intro}>
        <h2>Vehicle &amp; problem</h2>
        <p>Tell us what needs towing so we can send the right truck.</p>
      </div>

      <div className={styles.fields}>
        <Input
          label="Vehicle registration"
          name="vehicleReg"
          value={details.vehicleReg}
          onChange={(event) => {
            onChange({ ...details, vehicleReg: event.target.value });
            setErrors((prev) => ({ ...prev, vehicleReg: undefined }));
          }}
          placeholder="KDA 123A"
          hint="The number plate of the broken-down vehicle"
          error={errors.vehicleReg}
          autoComplete="off"
          maxLength={15}
          required
        />
        <Input
          label="Vehicle model"
          name="vehicleModel"
          value={details.vehicleModel}
          onChange={(event) => {
            onChange({ ...details, vehicleModel: event.target.value });
            setErrors((prev) => ({ ...prev, vehicleModel: undefined }));
          }}
          placeholder="Toyota Corolla"
          error={errors.vehicleModel}
          autoComplete="off"
          maxLength={80}
          required
        />
        <Textarea
          label="What is the problem?"
          name="problem"
          value={details.problem}
          onChange={(event) => {
            onChange({ ...details, problem: event.target.value });
            setErrors((prev) => ({ ...prev, problem: undefined }));
          }}
          placeholder="Engine will not start, flat tyre, accident…"
          error={errors.problem}
          maxLength={1000}
          required
        />
      </div>

      <fieldset className={styles.typeGroup}>
        <legend className={styles.legend}>Truck type</legend>
        <div className={styles.typeOptions}>
          {truckTypes.map((option) => (
            <label
              key={option}
              className={[
                styles.typeOption,
                details.type === option ? styles.typeOptionSelected : "",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              <input
                type="radio"
                name="type"
                value={option}
                checked={details.type === option}
                onChange={() => onChange({ ...details, type: option })}
                className={styles.radio}
              />
              <span className={styles.typeCopy}>
                <span className={styles.typeName}>
                  {TRUCK_TYPE_LABELS[option]}
                </span>
                <span className={styles.typeHint}>
                  {typeDescriptions[option]}
                </span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <Button type="submit" fullWidth trailingIcon={ArrowRight01Icon}>
        Set pickup &amp; drop-off
      </Button>
    </form>
  );
}
