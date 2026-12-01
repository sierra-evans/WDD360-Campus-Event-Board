require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcrypt'); // or 'bcryptjs' if that's what you installed
const Event = require('./models/Event');

const daysFromNow = (d, hour) => {
  const date = new Date();
  date.setDate(date.getDate() + d);
  date.setHours(hour, 0, 0, 0);
  return date;
};

async function seed() {
  await mongoose.connect(process.env.MONGODB_URI);
  const passcodeHash = await bcrypt.hash('test1234', 10); // same passcode for all seed events

  await Event.deleteMany({});
  await Event.insertMany([
    { title: 'Hackathon 2026', description: '24-hour coding event with prizes.', category: 'tech',
      location: 'Engineering Building', startTime: daysFromNow(3, 18), capacity: 50,
      organizerName: 'Coding Club', passcodeHash },
    { title: 'Club Fair', description: 'Meet every student club on campus.', category: 'social',
      location: 'Student Union', startTime: daysFromNow(5, 11), capacity: 200,
      organizerName: 'Student Life', passcodeHash },
    { title: 'Study Night', description: 'Quiet group study with free snacks.', category: 'academic',
      location: 'Library, Room 204', startTime: daysFromNow(7, 19), capacity: 20,
      organizerName: 'Honors Society', passcodeHash },
    { title: 'Intramural Soccer', description: 'Casual 5v5 games, all skill levels.', category: 'sports',
      location: 'Rec Field 2', startTime: daysFromNow(9, 17), capacity: 30,
      organizerName: 'Campus Rec', passcodeHash },
    { title: 'Open Mic Night', description: 'Music, poetry, and comedy.', category: 'arts',
      location: 'Campus Cafe', startTime: daysFromNow(12, 20), capacity: 40,
      organizerName: 'Arts Collective', passcodeHash }
  ]);

  console.log('Seeded 5 events (passcode for all: test1234)');
  await mongoose.disconnect();
}

seed().catch((err) => { console.error(err); process.exit(1); });