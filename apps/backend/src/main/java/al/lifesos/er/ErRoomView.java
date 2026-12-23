package al.lifesos.er;

import java.util.List;

public record ErRoomView(
		String id,
		String code,
		String name,
		String status,
		StaffRef headDoctor,
		List<StaffRef> doctors,
		List<StaffRef> paramedics,
		List<BedView> beds,
		List<ErCaseView> patients) {
}
