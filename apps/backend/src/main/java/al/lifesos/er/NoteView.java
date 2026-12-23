package al.lifesos.er;

public record NoteView(
		String id, String text, String authorStaffId, String authorName, String createdAt, String category) {
}
