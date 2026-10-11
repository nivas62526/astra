import 'package:flutter_test/flutter_test.dart';
import 'package:astra_mobile/main.dart';

void main() {
  testWidgets('ASTRA mobile home screen renders', (WidgetTester tester) async {
    await tester.pumpWidget(const AstraApp());

    expect(find.text('ASTRA'), findsWidgets);
    expect(find.text('YOUR INTELLIGENCE SPACE'), findsOneWidget);
    expect(find.text('ASTRA CORE'), findsOneWidget);
  });
}
