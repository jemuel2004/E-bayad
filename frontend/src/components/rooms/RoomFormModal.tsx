import { useEffect, useRef, useState } from "react";
import type { AdminRoom, RoomFormData, RoomImage, RoomStatus } from "../../services/roomService";
import { getRoom, setPrimaryImage, uploadRoomImage } from "../../services/roomService";
import { Button } from "../Button";
import { Combobox } from "../Combobox";
import { Modal } from "../Modal";
import { ROOM_TYPE_OPTIONS } from "../../config/roomTypes";
import { getApiErrorMessage } from "../../utils/errorMessage";
import {
  RoomImageUploader,
  type StagedImage,
} from "./RoomImageUploader";

const CAPACITY_OPTIONS = [1, 2, 3, 4];

// Price and capacity are kept as strings while the admin is editing them -
// converting eagerly to a number is what previously locked Price at 0
// (Number("") === 0 forced the field back to "0" on every keystroke that
// cleared it). They are only converted to real numbers at submit time, in
// handleSubmit below.
interface RoomFormState {
  room_number: string;
  type: string;
  price: string;
  capacity: string;
  status: RoomStatus;
  description: string;
}

const EMPTY_FORM: RoomFormState = {
  room_number: "",
  type: "",
  price: "",
  capacity: "",
  status: "available",
  description: "",
};

interface RoomFormModalProps {
  open: boolean;
  room: AdminRoom | null;
  onClose: () => void;
  onSubmit: (data: RoomFormData) => Promise<AdminRoom>;
  /** Fired once the whole flow (room + any staged image uploads) has
   * settled, so the Room Management table can refresh exactly once at the
   * right time - not before images have finished uploading. */
  onSaved: (room: AdminRoom) => void;
}

export function RoomFormModal({ open, room, onClose, onSubmit, onSaved }: RoomFormModalProps) {
  const [form, setForm] = useState<RoomFormState>(EMPTY_FORM);
  const [amenitiesInput, setAmenitiesInput] = useState("");
  const [existingImages, setExistingImages] = useState<RoomImage[]>([]);
  const [stagedImages, setStagedImages] = useState<StagedImage[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ price?: string; capacity?: string }>({});
  const [isSaving, setIsSaving] = useState(false);
  // The id of the room this modal session has saved (either the room being
  // edited, or a brand-new room created during this Add Room submit) - used
  // only to target image uploads/retries, never to switch the modal into a
  // different "mode" or change its title.
  const savedRoomIdRef = useRef<number | null>(null);

  useEffect(() => {
    if (room) {
      setForm({
        room_number: room.room_number,
        type: room.type,
        price: String(room.price),
        capacity: String(room.capacity),
        status: room.status,
        description: room.description ?? "",
      });
      setAmenitiesInput((room.amenities ?? []).join(", "));
      setExistingImages(room.images);
      savedRoomIdRef.current = room.id;
    } else {
      setForm(EMPTY_FORM);
      setAmenitiesInput("");
      setExistingImages([]);
      savedRoomIdRef.current = null;
    }
    // Revoke any object URLs from a previous session before clearing.
    setStagedImages((prev) => {
      prev.forEach((s) => URL.revokeObjectURL(s.previewUrl));
      return [];
    });
    setError(null);
    setFieldErrors({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room, open]);

  // Belt-and-suspenders cleanup if the component unmounts entirely with
  // staged previews still held (e.g. navigating away mid-flow).
  useEffect(() => {
    return () => {
      stagedImages.forEach((s) => URL.revokeObjectURL(s.previewUrl));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handlePriceChange(raw: string) {
    // Allow only digits and at most one decimal point while typing, so
    // invalid characters can't be entered but the field can still be
    // cleared to "" or left mid-edit (e.g. "12.").
    if (raw === "" || /^\d*\.?\d*$/.test(raw)) {
      setForm({ ...form, price: raw });
    }
  }

  /** Uploads one staged image and returns its settled result. Also mirrors
   * that result into stagedImages state so the thumbnail/status badge
   * updates live while a multi-image save is still in progress. */
  async function uploadOneStaged(roomId: number, staged: StagedImage): Promise<StagedImage> {
    setStagedImages((prev) =>
      prev.map((s) => (s.localId === staged.localId ? { ...s, status: "uploading", error: undefined } : s))
    );
    let result: StagedImage;
    try {
      const uploaded = await uploadRoomImage(roomId, staged.file);
      result = { ...staged, status: "uploaded", uploadedImage: uploaded, error: undefined };
    } catch (err) {
      result = { ...staged, status: "failed", error: getApiErrorMessage(err, "Upload failed.") };
    }
    setStagedImages((prev) => prev.map((s) => (s.localId === staged.localId ? result : s)));
    return result;
  }

  async function handleRetryStaged(localId: string) {
    const roomId = savedRoomIdRef.current;
    const staged = stagedImages.find((s) => s.localId === localId);
    if (roomId === null || !staged) return;
    setIsSaving(true);
    await uploadOneStaged(roomId, staged);
    setIsSaving(false);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    const trimmedPrice = form.price.trim();
    const priceNumber = Number(trimmedPrice);
    const priceError =
      trimmedPrice === ""
        ? "Monthly rent is required."
        : !Number.isFinite(priceNumber) || priceNumber <= 0
          ? "Enter a valid amount greater than zero."
          : undefined;

    const capacityNumber = Number(form.capacity);
    const capacityError =
      form.capacity === "" || !CAPACITY_OPTIONS.includes(capacityNumber)
        ? "Select a capacity."
        : undefined;

    if (priceError || capacityError) {
      setFieldErrors({ price: priceError, capacity: capacityError });
      return;
    }
    setFieldErrors({});

    setIsSaving(true);
    try {
      const saved = await onSubmit({
        room_number: form.room_number,
        type: form.type,
        price: priceNumber,
        capacity: capacityNumber,
        status: form.status,
        description: form.description,
        amenities: amenitiesInput
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean),
      });
      savedRoomIdRef.current = saved.id;

      const pending = stagedImages.filter((s) => s.status === "ready" || s.status === "failed");
      const results: StagedImage[] = [];
      for (const staged of pending) {
        // eslint-disable-next-line no-await-in-loop
        results.push(await uploadOneStaged(saved.id, staged));
      }

      // Merge this round's results with any staged image that was already
      // uploaded in an earlier retry cycle, so the primary/failure checks
      // below see the true final state without depending on React's async
      // state updates having landed yet.
      const resultById = new Map(results.map((r) => [r.localId, r]));
      const settled = stagedImages.map((s) => resultById.get(s.localId) ?? s);

      const primaryChoice = settled.find((s) => s.isPrimaryCandidate && s.status === "uploaded");
      if (primaryChoice?.uploadedImage && !primaryChoice.uploadedImage.is_primary) {
        try {
          await setPrimaryImage(saved.id, primaryChoice.uploadedImage.id);
        } catch {
          // Non-fatal - the room and its images are already saved; the
          // Admin can still set the primary image manually afterward.
        }
      }

      const finalRoom = await getRoom(saved.id);
      onSaved(finalRoom);

      const anyFailed = settled.some((s) => s.status === "failed");
      if (anyFailed) {
        setExistingImages(finalRoom.images);
        setError(
          "Room saved. Some images failed to upload - retry them below or click Done to finish."
        );
        return;
      }

      onClose();
    } catch {
      setError("Could not save the room. Please check the fields and try again.");
    } finally {
      setIsSaving(false);
    }
  }

  const hasFailedUpload = stagedImages.some((s) => s.status === "failed");
  const roomAlreadySaved = savedRoomIdRef.current !== null && (hasFailedUpload || Boolean(room));
  const showDoneOnly = hasFailedUpload && savedRoomIdRef.current !== null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={room ? "Edit Room" : "Add Room"}
      footer={
        showDoneOnly ? (
          <Button type="button" onClick={onClose}>
            Done
          </Button>
        ) : (
          <>
            <Button type="button" variant="secondary" onClick={onClose} disabled={isSaving}>
              Cancel
            </Button>
            <Button type="submit" form="room-form" disabled={isSaving}>
              {isSaving ? "Saving..." : room ? "Save Changes" : "Save Room"}
            </Button>
          </>
        )
      }
    >
      <form id="room-form" onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">Room Number</span>
            <input
              required
              value={form.room_number}
              onChange={(e) => setForm({ ...form, room_number: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </label>
          <Combobox
            label="Type"
            required
            options={ROOM_TYPE_OPTIONS}
            value={form.type}
            onChange={(value) => setForm({ ...form, type: value })}
            placeholder="Select or type a room type"
          />
          <div>
            <label className="block text-sm">
              <span className="mb-1 block font-medium text-slate-700">Price (₱/month)</span>
              <input
                required
                type="text"
                inputMode="decimal"
                placeholder="Enter monthly rent"
                value={form.price}
                onChange={(e) => handlePriceChange(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </label>
            {fieldErrors.price && <p className="mt-1 text-sm text-red-600">{fieldErrors.price}</p>}
          </div>
          <div>
            <label className="block text-sm">
              <span className="mb-1 block font-medium text-slate-700">Capacity</span>
              <select
                required
                value={form.capacity}
                onChange={(e) => setForm({ ...form, capacity: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="" disabled>
                  Select capacity
                </option>
                {CAPACITY_OPTIONS.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            {fieldErrors.capacity && (
              <p className="mt-1 text-sm text-red-600">{fieldErrors.capacity}</p>
            )}
          </div>
          <label className="col-span-2 block text-sm">
            <span className="mb-1 block font-medium text-slate-700">Status</span>
            <select
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value as RoomStatus })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="available">Available</option>
              <option value="occupied">Occupied</option>
              <option value="maintenance">Maintenance</option>
            </select>
          </label>
        </div>

        <label className="block text-sm">
          <span className="mb-1 block font-medium text-slate-700">Description</span>
          <textarea
            rows={3}
            value={form.description ?? ""}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </label>

        <label className="block text-sm">
          <span className="mb-1 block font-medium text-slate-700">
            Amenities (comma-separated)
          </span>
          <input
            value={amenitiesInput}
            onChange={(e) => setAmenitiesInput(e.target.value)}
            placeholder="WiFi, CR, Study Desk"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </label>

        <div>
          <span className="mb-2 block text-sm font-medium text-slate-700">Photos</span>
          <RoomImageUploader
            roomId={savedRoomIdRef.current}
            existingImages={existingImages}
            onExistingImagesChange={setExistingImages}
            stagedImages={stagedImages}
            onStagedImagesChange={setStagedImages}
            onRetryStaged={handleRetryStaged}
            disabled={isSaving}
          />
        </div>

        {error && (
          <p className={`text-sm ${roomAlreadySaved ? "text-amber-700" : "text-red-600"}`}>
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}
