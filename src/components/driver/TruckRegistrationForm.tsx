"use client";

import { useState, type ChangeEvent, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { TruckDeliveryIcon } from "@hugeicons/core-free-icons";
import { Button } from "@/components/Button";
import { Input } from "@/components/Input";
import { registerTruck } from "@/app/driver/actions";
import { validateKenyanPlate } from "@/lib/driver/plate";
import {
  TRUCK_TYPE_LABELS,
  type TruckType,
} from "@/lib/driver/trucks";
import styles from "./TruckRegistrationForm.module.css";

const truckTypes: TruckType[] = ["flatbed", "hook"];

const typeDescriptions: Record<TruckType, string> = {
  flatbed: "The whole car rides on the bed",
  hook: "One end lifted for simple breakdowns",
};

export function TruckRegistrationForm() {
  const router = useRouter();
  const [plate, setPlate] = useState("");
  const [type, setType] = useState<TruckType>("flatbed");
  const [plateError, setPlateError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  function handlePlateChange(event: ChangeEvent<HTMLInputElement>) {
    setPlate(event.target.value);
    setPlateError(undefined);
    setFormError(null);
  }

  function handlePlateBlur() {
    const result = validateKenyanPlate(plate);
    if (result.ok) {
      setPlate(result.plate);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return;

    setFormError(null);
    const plateResult = validateKenyanPlate(plate);
    setPlateError(plateResult.ok ? undefined : plateResult.error);
    if (!plateResult.ok) return;

    setIsSubmitting(true);

    try {
      const result = await registerTruck({
        plate: plateResult.plate,
        type,
      });

      if (!result.ok) {
        setFormError(result.error);
        setIsSubmitting(false);
        return;
      }

      setPlate(result.truck.plate);
      router.refresh();
    } catch {
      setFormError("We could not register your truck. Check your connection and try again.");
      setIsSubmitting(false);
    }
  }

  return (
    <>
      <div className={styles.intro}>
        <h2>Register your truck</h2>
        <p>Add your number plate and truck type. One truck per driver.</p>
      </div>

      <form className={styles.form} onSubmit={handleSubmit} noValidate>
        <Input
          label="Number plate"
          name="plate"
          value={plate}
          onChange={handlePlateChange}
          onBlur={handlePlateBlur}
          placeholder="KDA 123A"
          hint="Kenyan format: KDA 123A or KT 1234"
          error={plateError}
          autoComplete="off"
          maxLength={12}
          required
          disabled={isSubmitting}
        />

        <fieldset className={styles.typeGroup} disabled={isSubmitting}>
          <legend className={styles.legend}>Truck type</legend>
          <div className={styles.typeOptions}>
            {truckTypes.map((option) => (
              <label
                key={option}
                className={[
                  styles.typeOption,
                  type === option ? styles.typeOptionSelected : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                <input
                  type="radio"
                  name="type"
                  value={option}
                  checked={type === option}
                  onChange={() => setType(option)}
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

        {formError ? (
          <p className={styles.formError} role="alert">
            {formError}
          </p>
        ) : null}

        <Button
          type="submit"
          fullWidth
          loading={isSubmitting}
          loadingText="Registering truck"
          leadingIcon={TruckDeliveryIcon}
        >
          Register truck
        </Button>

        <p className={styles.approvalNote}>
          New trucks start as “Awaiting approval”. The project owner approves
          them in the Supabase dashboard before you can go available.
        </p>
      </form>
    </>
  );
}
