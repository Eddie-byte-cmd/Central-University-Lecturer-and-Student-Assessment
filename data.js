export const courses = [
  { id: "itec301", code: "ITEC301", name: "Human-Computer Interaction", lecturer: "Dr. Seth Alornyo", initials: "SA", faculty: "School of Engineering and Technology", department: "Information Technology", level: 300, room: "", time: "Thu · 3:00 PM – 5:00 PM", day: "Thursday", rating: 0, reviews: 0, color: "mint", status: "Needs your voice" },
  { id: "itec303", code: "ITEC303", name: "Software Engineering", lecturer: "Dr. Kingsford Obeng Kwakye", initials: "OK", faculty: "School of Engineering and Technology", department: "Information Technology", level: 300, room: "", time: "Thu · 10:00 AM – 12:00 PM", day: "Thursday", rating: 0, reviews: 0, color: "peach", status: "Needs your voice" },
  { id: "itec305", code: "ITEC305", name: "Information Systems Project Management", lecturer: "Dr. Kingsford Obeng Kwakye", initials: "OK", faculty: "School of Engineering and Technology", department: "Information Technology", level: 300, room: "", time: "Thu · 12:00 PM – 2:00 PM", day: "Thursday", rating: 0, reviews: 0, color: "lavender", status: "Needs your voice" },
  { id: "itec311", code: "ITEC311", name: "Advance Web Programming", lecturer: "Mr. Frimpong Bill Kissi", initials: "BK", faculty: "School of Engineering and Technology", department: "Information Technology", level: 300, room: "", time: "Fri · 9:00 AM – 11:00 AM", day: "Friday", rating: 0, reviews: 0, color: "blue", status: "Needs your voice" },
  { id: "itec313", code: "ITEC313", name: "Cloud Computing and Communication", lecturer: "Mr. Charles Fomevor", initials: "CF", faculty: "School of Engineering and Technology", department: "Information Technology", level: 300, room: "", time: "Wed · 12:30 PM – 3:00 PM", day: "Wednesday", rating: 0, reviews: 0, color: "rose", status: "Needs your voice" },
  { id: "comp301", code: "COMP301", name: "Data Structure & Algorithm", lecturer: "Mr. Emmanuel Kyei", initials: "EK", faculty: "School of Engineering and Technology", department: "Computer Science", level: 300, room: "", time: "Wed · 12:00 PM – 2:00 PM", day: "Wednesday", rating: 0, reviews: 0, color: "mint", status: "Needs your voice" },
  { id: "comp303", code: "COMP303", name: "Operating System", lecturer: "Mr. Prince Modey", initials: "PM", faculty: "School of Engineering and Technology", department: "Computer Science", level: 300, room: "", time: "Mon · 9:00 AM – 11:00 AM", day: "Monday", rating: 0, reviews: 0, color: "peach", status: "Needs your voice" },
  { id: "comp305", code: "COMP305", name: "Artificial Intelligence", lecturer: "Dr. George K. Agordzo", initials: "KA", faculty: "School of Engineering and Technology", department: "Computer Science", level: 300, room: "", time: "Fri · 2:00 PM – 4:00 PM", day: "Friday", rating: 0, reviews: 0, color: "lavender", status: "Needs your voice" },
  { id: "comp309", code: "COMP309", name: "Intro. to Web Technology", lecturer: "Dr. Nana Baah Gyan", initials: "BG", faculty: "School of Engineering and Technology", department: "Computer Science", level: 300, room: "", time: "Tue · 7:00 AM – 10:00 AM", day: "Tuesday", rating: 0, reviews: 0, color: "blue", status: "Needs your voice" },
  { id: "comp311", code: "COMP311", name: "Programming Languages", lecturer: "Mr. Justice Williams Asare", initials: "WA", faculty: "School of Engineering and Technology", department: "Computer Science", level: 300, room: "", time: "Mon · 2:00 PM – 5:00 PM", day: "Monday", rating: 0, reviews: 0, color: "rose", status: "Needs your voice" },
  { id: "comp321", code: "COMP321", name: "Numerical Methods", lecturer: "Mr. Frederick Gardiner", initials: "FG", faculty: "School of Engineering and Technology", department: "Computer Science", level: 300, room: "", time: "Tue · 11:00 AM – 2:00 PM", day: "Tuesday", rating: 0, reviews: 0, color: "mint", status: "Needs your voice" },
  { id: "ce302", code: "CE 302", name: "Structural Analysis", lecturer: "Dr. Samuel Kofi", initials: "SK", faculty: "School of Engineering and Technology", department: "Civil Engineering", level: 300, room: "Engineering 02", time: "Mon · 1:30 PM", day: "Monday", rating: 4.2, reviews: 25, color: "blue", status: "Needs your voice" },
  { id: "ce305", code: "CE 305", name: "Fluid Mechanics", lecturer: "Mrs. Lydia Addo", initials: "LA", faculty: "School of Engineering and Technology", department: "Civil Engineering", level: 300, room: "Engineering 04", time: "Tue · 9:00 AM", day: "Tuesday", rating: 4.1, reviews: 22, color: "mint", status: "Needs your voice" },
  { id: "it401", code: "IT 401", name: "Enterprise Systems", lecturer: "Dr. Kwame Agyeman", initials: "KA", faculty: "School of Engineering and Technology", department: "Information Technology", level: 400, room: "A-206", time: "Fri · 10:00 AM", day: "Friday", rating: 4.3, reviews: 26, color: "lavender", status: "Needs your voice" },
  { id: "cs401", code: "CS 401", name: "Software Engineering", lecturer: "Mrs. Ama Darko", initials: "AD", faculty: "School of Engineering and Technology", department: "Computer Science", level: 400, room: "A-210", time: "Fri · 8:00 AM", day: "Friday", rating: 4.7, reviews: 36, color: "peach", status: "Needs your voice" },
  { id: "ce402", code: "CE 402", name: "Construction Management", lecturer: "Dr. Nana Osei", initials: "NO", faculty: "School of Engineering and Technology", department: "Civil Engineering", level: 400, room: "Engineering 06", time: "Thu · 2:00 PM", day: "Thursday", rating: 4.5, reviews: 29, color: "peach", status: "Needs your voice" }
];

export const initialReviews = [
  { id: "rv1", type: "student", courseId: "com312", course: "Communication Theory", courseCode: "COM 312", lecturer: "Dr. Samuel Osei", level: 300, date: "2026-11-18", rating: 4.8, answers: { clarity: 5, pace: 4, engagement: 5, materials: 5 }, tags: [], suggestion: "The case studies from local media were really helpful.", synced: true },
  { id: "rv2", type: "student", courseId: "bus304", course: "Organisational Behaviour", courseCode: "BUS 304", lecturer: "Mrs. Abena Owusu", level: 300, date: "2026-11-18", rating: 2.3, answers: { clarity: 2, pace: 2, engagement: 3, materials: 2 }, tags: [], suggestion: "It would help to slow down and share the slides beforehand.", synced: true },
  { id: "rv3", type: "lecturer", courseId: "ict326", course: "Human Computer Interaction", courseCode: "ICT 326", lecturer: "Mr. Michael Nartey", level: 300, date: "2026-11-17", rating: 4.1, answers: { prepared: 4, punctual: 5, grasp: 4, participated: 4 }, tags: [], suggestion: "Strong grasp during the prototyping exercise.", synced: true },
  { id: "rv4", type: "student", courseId: "eco318", course: "Development Economics", courseCode: "ECO 318", lecturer: "Dr. Efua Boateng", level: 300, date: "2026-11-16", rating: 4.4, answers: { clarity: 4, pace: 4, engagement: 5, materials: 4 }, tags: [], suggestion: "More visual summaries of the models would be great.", synced: true },
  { id: "rv5", type: "lecturer", courseId: "bus218", course: "Principles of Marketing", courseCode: "BUS 218", lecturer: "Mrs. Abena Owusu", level: 200, date: "2026-04-15", rating: 2.1, answers: { prepared: 2, punctual: 3, grasp: 2, participated: 2 }, tags: [], suggestion: "Revisit the segmentation framework next week.", synced: true },
  { id: "rv6", type: "student", courseId: "com418", course: "Media & Society", courseCode: "COM 418", lecturer: "Dr. Samuel Osei", level: 400, date: "2025-11-14", rating: 4.6, answers: { clarity: 5, pace: 4, engagement: 5, materials: 4 }, tags: [], suggestion: "Keep including Ghanaian media examples.", synced: true }
];

export const questions = [
  { key: "clarity", label: "The lecturer explains concepts clearly", icon: "◉" },
  { key: "pace", label: "The pace of the lecture felt right", icon: "◷" },
  { key: "engagement", label: "I felt engaged throughout the session" },
  { key: "materials", label: "The learning materials were helpful", icon: "▤" }
];

export const classQuestions = [
  { key: "prepared", label: "The class came prepared for the session", icon: "◉" },
  { key: "punctual", label: "Students arrived and participated on time", icon: "◷" },
  { key: "grasp", label: "The class demonstrated understanding" },
  { key: "participated", label: "Students contributed to class discussion", icon: "▤" }
];

// Directory of accounts shown in the admin portal (frontend fixture; not yet
// backed by the accounts collection).
export const accounts = [
  { id: "u-01", name: "Faculty Office", email: "faculty.office@central.edu.gh", role: "Admin", department: "", status: "Active" },
  { id: "u-02", name: "Ama Mensah", email: "ama.mensah@central.edu.gh", role: "Student", department: "Information Technology", status: "Active" },
  { id: "u-03", name: "Kwesi Boakye", email: "kwesi.boakye@central.edu.gh", role: "Student", department: "Computer Science", status: "Active" },
  { id: "u-04", name: "Efua Sarpong", email: "efua.sarpong@central.edu.gh", role: "Student", department: "Civil Engineering", status: "Suspended" },
  { id: "u-05", name: "Mr. Michael Nartey", email: "michael.nartey@central.edu.gh", role: "Lecturer", department: "Information Technology", status: "Active" },
  { id: "u-06", name: "Mrs. Ama Darko", email: "ama.darko@central.edu.gh", role: "Lecturer", department: "Information Technology", status: "Active" },
  { id: "u-07", name: "Dr. Kwame Agyeman", email: "kwame.agyeman@central.edu.gh", role: "Lecturer", department: "Information Technology", status: "Active" },
  { id: "u-08", name: "Dr. Nana Osei", email: "nana.osei@central.edu.gh", role: "Lecturer", department: "Civil Engineering", status: "Invited" },
  { id: "u-09", name: "Registrar's Office", email: "registrar@central.edu.gh", role: "Admin", department: "", status: "Active" },
  { id: "u-10", name: "Edward Kwame Adom Amissah", email: "edwardkwameadomamissah@central.edu.gh", role: "Admin", department: "", status: "Active" }
];
